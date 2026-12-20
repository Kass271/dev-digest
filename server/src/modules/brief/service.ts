import {
  BRIEF_LIMITS,
  PrBrief,
  type BlastResponse,
  type BriefSpecUse,
  type FeatureModelChoice,
  type GitHubClient,
  type Intent,
  type IssueMeta,
  type LLMProvider,
  type PrBriefResponse,
  type SmartDiffResponse,
  type SmartDiffRole,
} from '@devdigest/shared';
import { AppError, ConfigError, ConflictError, NotFoundError } from '../../platform/errors.js';
import { GenerationSlots } from '../../platform/generation-slots.js';
import { linkedIssueNumber } from '../../platform/linked-issue.js';
import { classifyLlmFailure, type LlmFailureReason } from '../../platform/llm-failure.js';
import { logPrompt, type PromptLogSink } from '../../platform/prompt-log.js';
import { withTimeout } from '../../platform/resilience.js';
import type { BriefProjectContext, ContextRepo } from '../project-context/service.js';
import { BriefModelOutput, ISSUE_FETCH_TIMEOUT_MS, SCHEMA_NAME } from './constants.js';
import {
  callerLinesByFile,
  changedRanges,
  clampBrief,
  groundFocus,
  groundingSet,
  groundRisks,
  isBlastMissing,
  snapLine,
} from './helpers.js';
import { buildBriefMessages, promptSectionInfo, type BriefPrompt } from './prompt.js';
import type { BriefStore } from './repository.js';

/** What the brief reads of the PR record. */
export interface BriefPull {
  repoId: string;
  number: number;
  title: string;
  body: string | null;
  headSha: string;
  additions: number;
  deletions: number;
  filesCount: number;
}

export interface BriefPrFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** Narrow dependencies, wired in `platform/container.ts`: the service never sees the container. */
export interface BriefDeps {
  store: BriefStore;
  /** ReviewRepository satisfies it structurally. */
  pulls: {
    getPull(workspaceId: string, prId: string): Promise<BriefPull | undefined>;
    getPrFiles(prId: string): Promise<BriefPrFile[]>;
  };
  repo: (workspaceId: string, repoId: string) => Promise<ContextRepo | undefined>;
  /** The stored intent; never derived here. */
  intent: (workspaceId: string, prId: string) => Promise<Intent | null>;
  blast: (workspaceId: string, prId: string) => Promise<BlastResponse>;
  smartDiff: (workspaceId: string, prId: string) => Promise<SmartDiffResponse>;
  github: () => Promise<Pick<GitHubClient, 'getIssue'>>;
  docs: (workspaceId: string, repo: ContextRepo) => Promise<BriefProjectContext>;
  resolveModel: (workspaceId: string) => Promise<FeatureModelChoice>;
  llm: (provider: FeatureModelChoice['provider']) => Promise<LLMProvider>;
  countTokens: (text: string) => number;
  now?: () => Date;
  llmTimeoutMs?: number;
  issueTimeoutMs?: number;
  slots?: GenerationSlots;
}

/** The slice of a request (pino) logger the service uses. */
export interface BriefLog extends PromptLogSink {
  warn(obj: Record<string, unknown>, msg: string): void;
}

/** The LLM call failed. The client gets a generic message; `reason` is for the log only. */
class GenerationFailedError extends AppError {
  constructor(public readonly reason: LlmFailureReason) {
    super('brief_generation_failed', "Couldn't generate the brief.", 502);
  }
}

/** The fields of the outcome log line (spec §9.6); filled as the generation proceeds. */
interface Outcome {
  provider: string | null;
  model: string | null;
  attempts: number | null;
  inputTokens: number | null;
  sectionTokens: Record<string, number>;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  missingInputs: string[];
  filesListed: number;
  specsSent: number;
  specsSkipped: number;
  droppedRisks: number;
  droppedFocus: number;
  droppedFileRefs: number;
}

export class BriefService {
  private readonly now: () => Date;
  private readonly llmTimeoutMs: number;
  private readonly issueTimeoutMs: number;
  private readonly slots: GenerationSlots;

  constructor(private deps: BriefDeps) {
    this.now = deps.now ?? (() => new Date());
    this.llmTimeoutMs = deps.llmTimeoutMs ?? BRIEF_LIMITS.LLM_TIMEOUT_MS;
    this.issueTimeoutMs = deps.issueTimeoutMs ?? ISSUE_FETCH_TIMEOUT_MS;
    this.slots =
      deps.slots ??
      new GenerationSlots(BRIEF_LIMITS.LLM_TIMEOUT_MS + BRIEF_LIMITS.GENERATING_GRACE_MS, () =>
        this.now().getTime(),
      );
  }

  /** The stored brief; no LLM or GitHub request. */
  async get(workspaceId: string, prId: string): Promise<PrBriefResponse> {
    const pr = await this.requirePull(workspaceId, prId);
    // Read the flag first: a generation that ends in between must not yield "done, old brief".
    const generating = this.slots.isActive(prId);
    const stored = await this.deps.store.get(workspaceId, prId);
    const parsed = PrBrief.safeParse(stored?.json);
    const brief = parsed.success ? parsed.data : null;
    return { brief, stale: brief !== null && brief.head_sha !== pr.headSha, generating };
  }

  /** One LLM request per call; the previous brief stays unless this one succeeds. */
  async generate(workspaceId: string, prId: string, log: BriefLog): Promise<PrBriefResponse> {
    const pr = await this.requirePull(workspaceId, prId);
    const token = this.slots.tryAcquire(prId);
    if (!token) {
      throw new ConflictError(
        'brief_in_progress',
        'A brief is already being generated for this pull request.',
      );
    }
    try {
      const files = await this.deps.pulls.getPrFiles(prId);
      if (files.length === 0) {
        throw new ConflictError('brief_no_files', 'This pull request has no changed files yet.');
      }
      return await this.runGeneration(workspaceId, prId, pr, files, token, log);
    } finally {
      this.slots.release(prId, token);
    }
  }

  // ---------------------------------------------------------------- internals

  private async requirePull(workspaceId: string, prId: string): Promise<BriefPull> {
    const pr = await this.deps.pulls.getPull(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    return pr;
  }

  private async runGeneration(
    workspaceId: string,
    prId: string,
    pr: BriefPull,
    files: BriefPrFile[],
    token: symbol,
    log: BriefLog,
  ): Promise<PrBriefResponse> {
    const startedAt = this.now().getTime();
    const outcome: Outcome = {
      provider: null,
      model: null,
      attempts: null,
      inputTokens: null,
      sectionTokens: {},
      tokensIn: null,
      tokensOut: null,
      costUsd: null,
      missingInputs: [],
      filesListed: 0,
      specsSent: 0,
      specsSkipped: 0,
      droppedRisks: 0,
      droppedFocus: 0,
      droppedFileRefs: 0,
    };
    const line = () => ({ prId, ...outcome, latencyMs: this.now().getTime() - startedAt });

    try {
      const brief = await this.buildBrief(workspaceId, prId, pr, files, outcome, log);
      // A result that outlived its slot is late: never store it over a newer one.
      if (!this.slots.owns(prId, token)) throw new GenerationFailedError('timeout');
      if (!(await this.deps.store.upsert(workspaceId, prId, brief))) {
        throw new NotFoundError('Pull request not found');
      }
      log.info({ ...line(), outcome: 'ok' }, 'pr brief generated');
      return { brief, stale: false, generating: false };
    } catch (err) {
      const reason =
        err instanceof GenerationFailedError
          ? err.reason
          : err instanceof ConfigError
            ? 'config_error'
            : 'internal_error';
      log.warn({ ...line(), outcome: 'failed', reason }, 'pr brief failed');
      throw err;
    }
  }

  /** Facts → one model request → grounded, clamped brief. */
  private async buildBrief(
    workspaceId: string,
    prId: string,
    pr: BriefPull,
    files: BriefPrFile[],
    outcome: Outcome,
    log: BriefLog,
  ): Promise<PrBrief> {
    const choice = await this.deps.resolveModel(workspaceId);
    outcome.provider = choice.provider;
    outcome.model = choice.model;

    const repo = await this.deps.repo(workspaceId, pr.repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    const issueNumber = linkedIssueNumber(pr.body);
    const [intent, blast, smart, issue, context] = await Promise.all([
      this.deps.intent(workspaceId, prId),
      // A fact that cannot be computed is reported as missing, not as a failure.
      this.deps.blast(workspaceId, prId).catch(() => {
        log.warn({ prId }, 'blast radius could not be computed');
        return null;
      }),
      this.deps.smartDiff(workspaceId, prId).catch(() => {
        log.warn({ prId }, 'smart diff could not be computed');
        return null;
      }),
      issueNumber === null ? null : this.fetchIssue(repo, issueNumber),
      this.deps.docs(workspaceId, repo).catch((): BriefProjectContext => {
        log.warn({ prId }, 'attached documents could not be read');
        return { commitSha: null, docs: [], skipped: [] };
      }),
    ]);

    const roles = new Map<string, { role: SmartDiffRole; findingLines: number[] }>(
      (smart?.groups ?? []).flatMap((g) =>
        g.files.map((f) => [f.path, { role: g.role, findingLines: f.finding_lines }] as const),
      ),
    );
    const diffFiles = files.map((f) => ({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
      role: roles.get(f.path)?.role ?? null,
      ranges: changedRanges(f.patch),
      findingLines: roles.get(f.path)?.findingLines ?? [],
    }));

    const prompt = await buildBriefMessages(
      {
        title: pr.title,
        description: pr.body,
        issue,
        intent,
        blast,
        diff: {
          filesTotal: pr.filesCount,
          additions: pr.additions,
          deletions: pr.deletions,
          files: diffFiles,
        },
        specs: context.docs,
      },
      this.deps.countTokens,
    );
    const specs: BriefSpecUse[] = [
      ...prompt.specUses,
      ...context.skipped.map((s) => ({ path: s.path, status: 'skipped' as const, tokens: 0 })),
    ];
    outcome.inputTokens = prompt.inputTokens;
    outcome.sectionTokens = Object.fromEntries(prompt.sections.map((s) => [s.name, s.tokens]));
    outcome.missingInputs = prompt.missing;
    outcome.filesListed = prompt.filesListed;
    outcome.specsSkipped = specs.filter((s) => s.status === 'skipped').length;
    outcome.specsSent = specs.length - outcome.specsSkipped;

    const subject = `${repo.owner}/${repo.name}#${pr.number}`;
    const answer = await this.askModel(choice, subject, prompt, outcome, log);

    const blastMissing = isBlastMissing(blast);
    const set = groundingSet(files.map((f) => f.path), blast);
    const risks = groundRisks(answer.risks, set);
    const focus = groundFocus(answer.review_focus, set);
    const lines = {
      ranges: new Map(diffFiles.map((f) => [f.path, f.ranges])),
      findingLines: new Map(diffFiles.map((f) => [f.path, f.findingLines])),
      callerLines: callerLinesByFile(blast),
    };
    const clamped = clampBrief({
      summary: answer.summary,
      risks: risks.risks,
      review_focus: focus.items.map((i) => ({ ...i, line: snapLine(i.file, i.line, lines) })),
    });
    outcome.droppedRisks = risks.droppedRisks;
    outcome.droppedFocus = focus.dropped;
    outcome.droppedFileRefs = risks.droppedFileRefs;
    if (!clamped.summary) throw new GenerationFailedError('invalid_output');

    const brief = PrBrief.safeParse({
      intent,
      blast: blastMissing ? null : blast,
      risks: { risks: clamped.risks },
      history: { history: [] },
      summary: clamped.summary,
      review_focus: clamped.review_focus,
      head_sha: pr.headSha,
      generated_at: this.now().toISOString(),
      provider: choice.provider,
      model: choice.model,
      tokens_in: outcome.tokensIn,
      tokens_out: outcome.tokensOut,
      cost_usd: outcome.costUsd,
      missing_inputs: prompt.missing,
      inputs: {
        input_tokens: prompt.inputTokens,
        files_total: pr.filesCount,
        files_stored: files.length,
        files_listed: prompt.filesListed,
        // The referenced number, also when the issue could not be fetched (EC-5).
        linked_issue: issueNumber,
        specs,
        dropped: {
          risks: risks.droppedRisks,
          review_focus: focus.dropped,
          file_refs: risks.droppedFileRefs,
        },
      },
    });
    // A bug here, not bad input: a ZodError would surface as a 422 with details.
    if (!brief.success) throw new AppError('internal_error', 'Internal error', 500);
    return brief.data;
  }

  /**
   * Null when GitHub is not configured or the issue cannot be fetched in time:
   * the client's retries must not outlive the generation slot.
   */
  private async fetchIssue(repo: ContextRepo, n: number): Promise<IssueMeta | null> {
    try {
      const fetched = this.deps
        .github()
        .then((gh) => gh.getIssue({ owner: repo.owner, name: repo.name }, n));
      return await withTimeout(fetched, this.issueTimeoutMs);
    } catch {
      return null;
    }
  }

  private async askModel(
    choice: FeatureModelChoice,
    subject: string,
    prompt: BriefPrompt,
    outcome: Outcome,
    log: BriefLog,
  ): Promise<BriefModelOutput> {
    const sessionId = `${subject}:brief`;
    logPrompt(log, {
      feature: 'risk_brief',
      provider: choice.provider,
      model: choice.model,
      sessionId,
      sections: promptSectionInfo(prompt.sections),
    });

    const llm = await this.deps.llm(choice.provider); // ConfigError (no key) propagates
    try {
      const result = await withTimeout(
        llm.completeStructured({
          model: choice.model,
          schema: BriefModelOutput,
          schemaName: SCHEMA_NAME,
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
          maxRetries: 0,
          maxTokens: BRIEF_LIMITS.OUTPUT_MAX_TOKENS,
          // A reasoning model would spend the output cap before it answers.
          reasoning: 'off',
          timeoutMs: this.llmTimeoutMs,
          sessionId,
        }),
        this.llmTimeoutMs,
      );
      outcome.attempts = result.attempts;
      outcome.tokensIn = result.tokensIn;
      outcome.tokensOut = result.tokensOut;
      outcome.costUsd = result.costUsd;
      return result.data;
    } catch (err) {
      throw new GenerationFailedError(classifyLlmFailure(err));
    }
  }
}
