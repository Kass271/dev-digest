import type { Container } from '../../platform/container.js';
import {
  PROJECT_CONTEXT_LIMITS,
  type IntentTraceSnapshot,
  type ProjectContextTrace,
  type Provider,
  type Review,
  type RunTrace,
  type UnifiedDiff,
} from '@devdigest/shared';
import {
  reviewPullRequest,
  countBlockers,
  wrapSkill,
  resolveProjectDocs,
  type ProjectDocInput,
} from '@devdigest/reviewer-core';
import { RunLogger } from '../../platform/run-logger.js';
import { buildPromptRecord, correlationIdOf } from '../../platform/prompt-log.js';
import * as schema from '../../db/schema.js';
import type { AgentRow } from '../../db/rows.js';
import type { ReviewRepository, FindingRow, PullRow, ReviewRow } from './repository.js';
import { REVIEW_STRATEGY } from './constants.js';
import { printable, taskLine } from './helpers.js';
import { loadDiff } from './diff-loader.js';
import type { ForReviewResult } from '../intent/service.js';

/** Thrown by a run when the user cancels it mid-flight (between map files). */
export class RunCancelledError extends Error {
  constructor() {
    super('Run cancelled');
    this.name = 'RunCancelledError';
  }
}

/** Minimal structured logger (pino-compatible: (obj, msg)) for runtime logs. */
export type Logger = {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
  /** pino child loggers expose bindings (incl. reqId = the correlation id). */
  bindings?: () => Record<string, unknown>;
};

// A reduced "Review per file" — same schema as Review (the model returns a small
// Review per file; we merge findings + take the worst verdict / mean score).
export type RunOutcome = {
  review: ReviewRow;
  findings: FindingRow[];
  grounding: string;
  raw: Review;
};

/**
 * Owns the background execution of queued agent runs (extracted from
 * ReviewService; behaviour unchanged). Loads the diff once and derives the PR
 * intent once (non-fatal; see IntentService.forReview), then
 * map-reduces each agent, streaming events over the runBus and persisting each
 * review. Per-agent failures are isolated.
 */
export class ReviewRunExecutor {
  constructor(
    private container: Container,
    private repo: ReviewRepository,
    private agents: Container['agentsRepo'],
  ) {}

  /**
   * Background execution of the queued agent runs (NOT awaited by the route).
   * Loads the diff + intent once, then map-reduces each agent, streaming events
   * over the runBus and persisting each review. Per-agent failures are isolated.
   */
  async executeRuns(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    jobs: { agent: AgentRow; runId: string }[],
    logger?: Logger,
  ): Promise<void> {
    // ONE logger fanned out over every queued run: shared pre-work (diff +
    // intent) is streamed into each target agent's Live Log and persisted into
    // each run's trace. Per-agent work below narrows it to a single run.
    const runLog = new RunLogger(
      this.container.runBus,
      jobs.map((j) => j.runId),
      logger,
      {
        prId: pull.id,
        ...(correlationIdOf(logger) !== undefined ? { correlationId: correlationIdOf(logger) } : {}),
      },
    );

    // Pre-work failure (e.g. diff load) fails EVERY queued run. The error was
    // already emitted via runLog (fanned out → in each run's buffer); here we
    // mark the rows failed and persist the buffered log so it survives a reload.
    const failAll = async (msg: string) => {
      for (const { runId, agent } of jobs) {
        await this.repo
          .completeAgentRun(runId, {
            status: 'failed',
            durationMs: 0,
            tokensIn: 0,
            tokensOut: 0,
            findingsCount: 0,
            grounding: '0/0 passed',
            error: msg,
          })
          .catch(() => undefined);
        await this.repo
          .saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed'))
          .catch(() => undefined);
        this.container.runBus.complete(runId);
      }
    };

    let diff: UnifiedDiff;
    try {
      diff = await runLog.step('Loading PR diff', () => loadDiff(this.container, this.repo, workspaceId, pull, repo), {
        kind: 'tool',
      });
    } catch (err) {
      runLog.error(`Failed to load PR diff: ${(err as Error).message}`);
      await failAll(`Failed to load PR diff: ${(err as Error).message}`);
      return;
    }
    runLog.info(`Diff ready — ${diff.files.length} changed file(s); starting ${jobs.length} agent run(s)`);

    // Derive the PR intent ONCE per review run (shared by every agent). Never
    // throws: any failure is logged and the run proceeds without intent. Its
    // cost lives on pr_intent — never added to agent_runs.cost_usd (AC9).
    const intent = await this.container.intent.forReview(workspaceId, pull.id, diff.files, runLog);

    for (const { agent, runId } of jobs) {
      const agentStart = Date.now();
      logger?.info(
        { runId, agent: agent.name, provider: agent.provider, model: agent.model, prId: pull.id },
        `review: agent "${agent.name}" started (${agent.provider}/${agent.model})`,
      );
      try {
        const outcome = await this.runOneAgent(workspaceId, pull, repo, diff, agent, runId, runLog, intent);
        logger?.info(
          {
            runId,
            agent: agent.name,
            findings: outcome.findings.length,
            grounding: outcome.grounding,
            durationMs: Date.now() - agentStart,
          },
          `review: agent "${agent.name}" done — ${outcome.findings.length} finding(s)`,
        );
      } catch (err) {
        // runOneAgent already persisted the failure/cancel (status + error +
        // trace) and completed the bus; here we only log at the run level.
        const cancelled = err instanceof RunCancelledError;
        logger?.[cancelled ? 'info' : 'error'](
          { runId, agent: agent.name, err: (err as Error).message, durationMs: Date.now() - agentStart },
          `review: agent "${agent.name}" ${cancelled ? 'cancelled' : 'failed'}`,
        );
      }
    }
  }

  /** Execute a single agent's review against a PR, streaming progress. */
  private async runOneAgent(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    diff: UnifiedDiff,
    agent: AgentRow,
    runId: string,
    parentLog: RunLogger,
    intent: ForReviewResult,
  ): Promise<RunOutcome> {
    const start = Date.now();
    // Narrow the fanned-out pre-work logger to THIS run; the shared diff/intent
    // events are already in this run's buffer, so the persisted trace below
    // (built from the buffer) includes them too.
    const sessionId = `${repo.owner}/${repo.name}#${pull.number}:${agent.name}`;
    const runLog = parentLog.forRun(runId, { agent: agent.name, runId, sessionId });

    runLog.info(`Starting review with agent "${agent.name}" (${agent.provider}/${agent.model})`);

    // Kept outside the `try` so a failed or cancelled run's trace carries it.
    let projectContext: ProjectContextTrace | undefined;

    try {
      // The shared intent step may have taken a while — honour a cancel first.
      if (this.container.runBus.isCancelled(runId)) throw new RunCancelledError();

      // Resolve the agent's LLM provider. (container.llm throws if the provider
      // key is missing — caught below and persisted as a failed run.)
      const llm = await runLog.step(
        `Resolving ${agent.provider} provider`,
        () => this.container.llm(agent.provider as Provider),
        { kind: 'tool' },
      );

      // Per-agent repo-intel toggle (Agent editor). When an agent opts out we
      // skip all enrichment entirely so its prompt is identical to the
      // repo-intel-off baseline — independent of the global REPO_INTEL_ENABLED
      // flag, which still gates the facade internally.
      const repoIntelOn = agent.repoIntel !== false;
      if (!repoIntelOn) runLog.info('Repo intel disabled for this agent — skipping context enrichment');

      // T1.3 — callers-in-prompt. Best-effort: when repo-intel is off the facade
      // returns []; we omit the section and behavior is identical to the
      // pre-T1.3 prompt (acceptance #10).
      const callersDigest = repoIntelOn
        ? await this.buildCallersDigest(pull.repoId, diff, runLog)
        : undefined;

      // T3 — repo skeleton + "changed files are top-5%" framing. Both best-
      // effort: when repo-intel is off / unindexed the facade degrades and the
      // prompt is identical to the pre-T3 shape.
      const repoMap = repoIntelOn ? await this.buildRepoMapDigest(pull.repoId, runLog) : undefined;
      const rankNote = repoIntelOn ? await this.buildRankNote(pull.repoId, diff, runLog) : '';

      const task = taskLine(pull) + rankNote;
      const prDescription = pull.body ?? intent.prBody ?? undefined;
      const promptIntent = intent.promptIntent ?? undefined;

      // Skills — configuration TEXT the agent reuses (never executed). Only
      // linked + ENABLED skills, in link order, at their latest version. The
      // engine wraps/escapes/budgets them (same rules as the CI runner).
      const effectiveSkills = await this.container.skills.effectiveForAgent(
        workspaceId,
        agent.id,
      );

      // Project documents attached to the agent or its effective skills. The
      // engine wraps and budgets them; this only reads, records and reports.
      const project = await this.loadProjectContext(
        workspaceId,
        repo,
        agent.id,
        effectiveSkills,
        runLog,
      );
      projectContext = project?.trace;

      // ---- Engine: assemble → single-pass → grounding -----------------------
      // The pure review pipeline lives in @devdigest/reviewer-core (shared with
      // the CI runner). The service owns only I/O: repo-intel context resolution
      // above, and persistence + observability below.
      const outcome = await reviewPullRequest({
        systemPrompt: agent.systemPrompt,
        model: agent.model,
        diff,
        llm,
        // Per-agent review strategy (configured in the Agent editor); falls back
        // to the studio default. single-pass = whole diff in one call.
        strategy: agent.strategy ?? REVIEW_STRATEGY,
        ...(effectiveSkills.length > 0
          ? {
              skills: effectiveSkills.map((s) => ({
                name: s.name,
                version: s.version,
                body: s.body,
              })),
            }
          : {}),
        // T1.3 — pass the callers digest only when we built one. assemblePrompt
        // omits the section when this is empty/undefined.
        ...(callersDigest ? { callers: callersDigest } : {}),
        // T3 — repo skeleton, same omit-when-empty contract.
        ...(repoMap ? { repoMap } : {}),
        // Attached project documents, same omit-when-empty contract.
        ...(project && project.docs.length > 0 ? { specs: project.docs } : {}),
        // PR author's description/body — untrusted; assemblePrompt wraps +
        // truncates it. Falls back to the body the intent step fetched from
        // GitHub when the DB row has none (AC11). Omitted when absent.
        ...(prDescription ? { prDescription } : {}),
        // Derived PR intent — untrusted, wrapped by the engine; reviewer-core
        // decides whether it reaches the prompt (level 'none' is omitted).
        ...(promptIntent ? { intent: promptIntent } : {}),
        task,
        sessionId,
        promptLog: {
          countTokens: (t) => this.container.tokenizer.count(t),
          verbose: this.container.config.promptLogVerbose,
          // Typed side channel -> pino ONLY (never SSE / trace): metadata, no text.
          onPrompt: (p) =>
            runLog.record(
              this.container.config.promptLogVerbose ? 'debug' : 'info',
              buildPromptRecord({
                feature: 'review',
                provider: agent.provider,
                model: p.model,
                runId,
                sessionId,
                mode: p.mode,
                chunk: p.chunk,
                sections: p.sections,
              }),
              'prompt assembled',
            ),
        },
        onEvent: (e) => runLog.event(e.kind, e.msg, e.data),
        checkCancelled: () => {
          if (this.container.runBus.isCancelled(runId)) throw new RunCancelledError();
        },
      });
      const { tokensIn, tokensOut, costUsd, grounding } = outcome;

      const keptFindings = outcome.review.findings;
      // Skills that actually reached the prompt (after the budget), with ids.
      // Tokens = the exact rendered <skill> block counted with the same
      // tokenizer repo-intel uses (per model call; map-reduce repeats it).
      const skillsUsed = outcome.skillsIncluded.flatMap((inc) => {
        const s = effectiveSkills.find((e) => e.name === inc.name);
        return s
          ? [
              {
                id: s.id,
                name: s.name,
                version: s.version,
                tokens: this.container.tokenizer.count(wrapSkill(inc)),
              },
            ]
          : [];
      });

      // ---- Persist review + findings ----------------------------------------
      const review = await this.repo.insertReview({
        workspaceId,
        prId: pull.id,
        agentId: agent.id,
        runId,
        kind: 'review',
        verdict: outcome.review.verdict,
        summary: outcome.review.summary,
        score: outcome.review.score,
        model: agent.model,
      });
      const findingRows = await this.repo.insertFindings(review.id, keptFindings);
      runLog.result(`Persisted review ${review.id} with ${findingRows.length} finding(s)`);

      // Mark the commit this review ran against so the PR list can tell
      // reviewed / needs-review (head moved) / stale apart.
      await this.repo.markReviewed(pull.id, pull.headSha);

      const durationMs = Date.now() - start;

      // Deterministic blocker count (severity ≥ the agent's gate) — the signal
      // the timeline colors on, NOT the model's self-reported verdict.
      const blockers = countBlockers(keptFindings, agent.ciFailOn);

      // ---- Observability: agent_runs + ONE run_traces document --------------
      await this.repo.completeAgentRun(runId, {
        status: 'done',
        durationMs,
        tokensIn,
        tokensOut,
        costUsd,
        findingsCount: findingRows.length,
        grounding,
        score: outcome.review.score,
        blockers,
        error: null,
      });

      const trace: RunTrace = {
        config: {
          agent: agent.name,
          version: String(agent.version),
          provider: agent.provider,
          model: agent.model,
          pr: pull.number,
          source: 'local',
        },
        stats: {
          duration_ms: durationMs,
          tokens_in: tokensIn,
          tokens_out: tokensOut,
          cost_usd: costUsd,
          findings: findingRows.length,
          grounding,
        },
        prompt_assembly: outcome.assembly,
        tool_calls: outcome.chunks.map((c) => ({
          tool: 'review_file',
          args: c.label,
          meta: outcome.mode,
          ms: Math.round(durationMs / Math.max(outcome.chunks.length, 1)),
        })),
        raw_output: outcome.raw,
        memory_pulled: [],
        specs_read: projectContext?.included.map((d) => d.path) ?? [],
        ...(projectContext ? { project_context: projectContext } : {}),
        // Persisted log = the run's FULL event buffer (incl. shared pre-work:
        // diff load + intent), not just events recorded inside this method.
        log: runLog.logFor(runId),
        skills_used: skillsUsed,
        intent: intent.snapshot,
      };
      runLog.info('Run complete; trace persisted');
      await this.repo.saveRunTrace(runId, trace);
      this.container.runBus.complete(runId);

      return { review, findings: findingRows, grounding, raw: outcome.review };
    } catch (err) {
      // Failure/cancel: persist status + the error text + the log-so-far so the
      // run (and WHY it failed) is visible on the UI after a reload.
      const cancelled = err instanceof RunCancelledError;
      const status = cancelled ? 'cancelled' : 'failed';
      const msg = cancelled ? 'Cancelled by user' : (err as Error).message;
      runLog.error(cancelled ? 'Run cancelled by user' : `Run failed: ${msg}`);
      await this.repo
        .completeAgentRun(runId, {
          status,
          durationMs: Date.now() - start,
          tokensIn: 0,
          tokensOut: 0,
          findingsCount: 0,
          grounding: '0/0 passed',
          error: msg,
        })
        .catch(() => undefined);
      await this.repo
        .saveRunTrace(
          runId,
          this.traceFromBuffer(
            runId,
            pull,
            agent,
            '0/0 passed',
            Date.now() - start,
            intent.snapshot,
            projectContext,
          ),
        )
        .catch(() => undefined);
      this.container.runBus.complete(runId);
      throw err;
    }
  }

  /**
   * The project documents for one agent run, plus what the trace records about
   * them. `undefined` when nothing is attached. Never fails the run. Log lines
   * carry paths and counts only, never document text.
   */
  private async loadProjectContext(
    workspaceId: string,
    repo: typeof schema.repos.$inferSelect,
    agentId: string,
    effectiveSkills: { id: string; name: string }[],
    runLog: RunLogger,
  ): Promise<{ docs: ProjectDocInput[]; trace: ProjectContextTrace } | undefined> {
    try {
      const resolved = await this.container.projectContext.resolveForRun(
        workspaceId,
        repo,
        agentId,
        effectiveSkills,
      );
      if (resolved.docs.length === 0 && resolved.skipped.length === 0) return undefined;

      const docs = resolved.docs.map(({ path, text }) => ({ path, text }));
      const budgeted = resolveProjectDocs(docs);
      const byPath = new Map(resolved.docs.map((d) => [d.path, d]));
      const included = budgeted.included.map(({ path, chars, rendered }) => {
        const doc = byPath.get(path)!;
        return {
          path,
          chars,
          tokens: this.container.tokenizer.count(rendered),
          via_agent: doc.viaAgent,
          via_skills: doc.viaSkills,
          sent_text: rendered,
        };
      });
      const skipped = [...resolved.skipped, ...budgeted.skipped];

      const tokens = included.reduce((sum, d) => sum + d.tokens, 0);
      const noun = included.length === 1 ? 'document' : 'documents';
      runLog.info(
        `Loaded ${included.length} project ${noun} (~${tokens.toLocaleString('en-US')} tokens per call)`,
      );
      for (const { path, reason } of skipped) {
        runLog.info(`Warning: project document ${printable(path)} skipped (${reason})`);
      }

      return {
        docs,
        trace: {
          commit_sha: resolved.commitSha,
          budget_chars: PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL,
          included,
          skipped,
        },
      };
    } catch (err) {
      // The raw error (paths, driver text) goes to the server log only, never into the run trace.
      runLog.info('Warning: project context not loaded');
      runLog.record('info', { err }, 'project context not loaded');
      return undefined;
    }
  }

  /**
   * Build a compact "Callers of changed symbols" digest for the prompt.
   *
   * Returns `undefined` when nothing should be added (flag off, no callers
   * found, or repo-intel errors) — `reviewPullRequest` omits the section in
   * that case (acceptance #10: flag off → identical prompt).
   *
   * Compact format: one bullet per caller, grouped by file. Trimmed (limit 10
   * rows per `getCallerSignatures` call) so the section stays under ~600
   * tokens even on heavy PRs.
   */
  private async buildCallersDigest(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return undefined;
    let rows;
    try {
      rows = await this.container.repoIntel.getCallerSignatures(repoId, changedFiles, 10);
    } catch (err) {
      // Never let an enrichment break the run — surface only as a Live Log info.
      runLog.info(`callers digest: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
    if (rows.length === 0) return undefined;

    const byFile = new Map<string, string[]>();
    for (const r of rows) {
      const lines = byFile.get(r.file) ?? [];
      lines.push(`- \`${r.symbol}\` — ${r.signature}`);
      byFile.set(r.file, lines);
    }
    const out: string[] = [];
    for (const [file, lines] of byFile) {
      out.push(`### ${file}`);
      out.push(...lines);
    }
    runLog.info(`callers digest: ${rows.length} caller signature(s) attached`);
    return out.join('\n');
  }

  /**
   * T3 — fetch the cached repo skeleton for the prompt's `## Repo skeleton`
   * slot. Returns `undefined` when repo-intel is off / the repo isn't indexed
   * (the facade degrades), so the prompt stays identical to the pre-T3 shape.
   */
  private async buildRepoMapDigest(
    repoId: string,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    try {
      const map = await this.container.repoIntel.getRepoMap(repoId);
      if (map.degraded || map.text.trim().length === 0) return undefined;
      runLog.info(`repo map: ${map.tokens} token(s) attached (cached=${map.cached})`);
      return map.text;
    } catch (err) {
      runLog.info(`repo map: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
  }

  /**
   * T3 — a one-line "N of M changed files are in the top 5% most-depended-on"
   * note appended to the task framing, so the model prioritises hot core files.
   * Empty string when repo-intel is off / no changed file is hot.
   */
  private async buildRankNote(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return '';
    try {
      const ranks = await this.container.repoIntel.getFileRank(repoId, changedFiles);
      if (ranks.length === 0) return '';
      const hot = ranks.filter((r) => r.percentile >= 95);
      if (hot.length === 0) return '';
      runLog.info(`file rank: ${hot.length}/${changedFiles.length} changed file(s) in top 5%`);
      return `\n\n${hot.length} of ${changedFiles.length} changed file(s) are in the top 5% most-depended-on (high blast risk) — prioritise their correctness.`;
    } catch {
      return '';
    }
  }

  /**
   * A minimal RunTrace whose `log` is the run's full SSE buffer — persisted on
   * failure/cancel (and pre-work failures) so the events (and WHY it failed)
   * survive a reload, not just the in-memory stream.
   */
  private traceFromBuffer(
    runId: string,
    pull: PullRow,
    agent: AgentRow,
    grounding: string,
    durationMs = 0,
    intent?: IntentTraceSnapshot,
    projectContext?: ProjectContextTrace,
  ): RunTrace {
    return {
      config: {
        agent: agent.name,
        version: String(agent.version),
        provider: agent.provider,
        model: agent.model,
        pr: pull.number,
        source: 'local',
      },
      stats: { duration_ms: durationMs, tokens_in: 0, tokens_out: 0, findings: 0, grounding },
      prompt_assembly: { system: agent.systemPrompt, skills: null, memory: null, specs: null, user: '' },
      tool_calls: [],
      raw_output: '',
      memory_pulled: [],
      specs_read: projectContext?.included.map((d) => d.path) ?? [],
      ...(projectContext ? { project_context: projectContext } : {}),
      log: this.container.runBus.buffer(runId).map((e) => ({ t: e.t, kind: e.kind, msg: e.msg })),
      ...(intent ? { intent } : {}),
    };
  }
}
