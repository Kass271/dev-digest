import type { PromptIntent, PromptSectionInfo } from '@devdigest/reviewer-core';
import type {
  FeatureModelChoice,
  GitHubClient,
  IntentTraceSnapshot,
  LLMProvider,
  PrIntentRecord,
  PrIntentResponse,
  RunEventKind,
  UnresolvedRef,
} from '@devdigest/shared';
import { IntentDerivation } from '@devdigest/shared';
import { AppError, ConfigError, ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import { INTENT_BUDGET_MS, INTENT_TIMEOUT_MS, MAX_DOC_RAW_BYTES, MAX_UNRESOLVED } from './constants.js';
import {
  collectRefs,
  finalizeIntent,
  inputHash,
  isStale,
  normalizeInputs,
  toPromptIntent,
  type RawIntentInputs,
} from './helpers.js';
import { buildIntentPrompt } from './prompt.js';
import { correlationIdOf, logPrompt, type PromptLogSink } from '../../platform/prompt-log.js';
import type { IntentStore, PullContext } from './repository.js';

export type IntentFailureReason = 'no_key' | 'timeout' | 'github_error' | 'llm_error' | 'schema_error';

/** A derivation failure with a machine-readable reason (never includes PR content). */
export class IntentError extends ExternalServiceError {
  constructor(
    public readonly reason: IntentFailureReason,
    options?: { cause?: unknown },
  ) {
    super(`Intent derivation failed: ${reason}`);
    if (options?.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}

/** Narrow dependencies (onion §8) — the container builds these, the service never sees it. */
export interface IntentDeps {
  store: IntentStore;
  github: () => Promise<GitHubClient>;
  llm: (provider: FeatureModelChoice['provider']) => Promise<LLMProvider>;
  resolveModel: (workspaceId: string) => Promise<FeatureModelChoice>;
  /** Token counter for prompt logging; chars/4 when omitted. */
  countTokens?: (text: string) => number;
  now?: () => Date;
}

/** The slice of a request (pino) logger deriveForPull uses. */
export interface RequestLog extends PromptLogSink {
  info(obj: Record<string, unknown>, msg: string): void;
}

/** The slice of RunLogger the service uses. */
export interface IntentLog {
  step<T>(
    label: string,
    fn: () => Promise<T>,
    opts?: { kind?: RunEventKind; data?: unknown },
  ): Promise<T>;
  info(msg: string, data?: unknown): void;
  result(msg: string, data?: unknown): void;
  /** Pino-only record (no SSE / trace); used for `prompt.assembled`. */
  record?(level: 'info' | 'debug', data: Record<string, unknown>, msg: string): void;
}

export interface DeriveOptions {
  force?: boolean;
  /** Changed files from the loaded diff (fresher than pr_files). */
  diffFiles?: { path: string; additions: number; deletions: number }[];
  /** Receives the sized (content-free) prompt description right before the LLM call. */
  onPrompt?: (p: { provider: string; model: string; sessionId: string; sections: PromptSectionInfo[] }) => void;
}

export interface DeriveResult {
  record: PrIntentRecord;
  cached: boolean;
  /** The PR body as seen during derivation (GitHub's, else the DB's). */
  prBody: string | null;
  latencyMs: number;
}

export interface ForReviewResult {
  snapshot: IntentTraceSnapshot;
  record: PrIntentRecord | null;
  /** Mapped intent for the engine; null only when derivation failed (reviewer-core decides what reaches the prompt). */
  promptIntent: PromptIntent | null;
  prBody: string | null;
}

/** Classify any thrown value into the logged reason enum. */
export function reasonOf(err: unknown): IntentFailureReason {
  if (err instanceof IntentError) return err.reason;
  if (err instanceof ConfigError) return 'no_key';
  return 'llm_error';
}

const isTimeout = (err: unknown) =>
  /time(d)?\s?out|abort/i.test(`${(err as Error)?.name ?? ''} ${(err as Error)?.message ?? ''}`);
const isSchema = (err: unknown) =>
  (err as Error)?.name === 'ZodError' ||
  /schema|valid(ation|ate)|parse|json/i.test((err as Error)?.message ?? '');

export class IntentService {
  private readonly now: () => Date;
  constructor(private deps: IntentDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** Stored intent for a PR + whether the PR head moved since. 404 outside the workspace. */
  async getForPull(workspaceId: string, prId: string): Promise<PrIntentResponse> {
    const view = await this.deps.store.get(workspaceId, prId);
    if (!view) throw new NotFoundError('Pull request not found');
    return {
      intent: view.stored?.record ?? null,
      stale: isStale(view.stored?.record, view.headSha),
      cached: view.stored !== null,
    };
  }

  /**
   * (Re)derive on demand (route). Throws AppErrors; response shape = GET.
   * Logs ids, counts, model and cost only — never PR text, docs or summary.
   */
  async deriveForPull(
    workspaceId: string,
    prId: string,
    force: boolean,
    log?: RequestLog,
  ): Promise<PrIntentResponse> {
    const res = await this.derive(workspaceId, prId, {
      force,
      ...(log
        ? {
            onPrompt: (p: Parameters<NonNullable<DeriveOptions['onPrompt']>>[0]) =>
              logPrompt(log, { feature: 'intent', ...p, correlationId: correlationIdOf(log) }),
          }
        : {}),
    });
    const r = res.record;
    log?.info(
      {
        prId,
        cache: res.cached ? 'hit' : 'miss',
        latencyMs: res.latencyMs,
        provider: r.provider,
        model: r.model,
        confidenceLevel: r.confidence_level,
        sources: r.sources.length,
        unresolved: r.unresolved_refs.length,
        costUsd: r.cost_usd,
      },
      'intent: derived',
    );
    return { intent: r, stale: false, cached: res.cached };
  }

  /**
   * Review-run step: never throws, never blocks a run longer than the budget.
   * Logs ids/counts only (pino mirrors event `data`).
   */
  async forReview(
    workspaceId: string,
    prId: string,
    diffFiles: DeriveOptions['diffFiles'],
    log: IntentLog,
  ): Promise<ForReviewResult> {
    const t0 = Date.now();
    try {
      const res = await log.step(
        'Deriving PR intent',
        () =>
          this.withBudget(
            this.derive(workspaceId, prId, {
              diffFiles,
              ...(log.record
                ? {
                    onPrompt: (p: Parameters<NonNullable<DeriveOptions['onPrompt']>>[0]) =>
                      logPrompt(
                        { info: (o, m) => log.record!('info', o, m) },
                        { feature: 'intent', ...p },
                      ),
                  }
                : {}),
            }),
          ),
        { kind: 'tool' },
      );
      const r = res.record;
      log.result(
        `PR intent: ${r.type}, confidence ${r.confidence_level} (${r.confidence.toFixed(2)}), ` +
          `${res.cached ? 'cached' : 'derived'} via ${r.provider ?? '?'}/${r.model ?? '?'}, ` +
          `${r.sources.length} source(s), ${r.unresolved_refs.length} unresolved ref(s)`,
        {
          event: 'intent.ready',
          cache: res.cached ? 'hit' : 'miss',
          provider: r.provider,
          model: r.model,
          confidence: r.confidence,
          level: r.confidence_level,
          source_ids: r.sources.map((s) => s.id),
          unresolved_kinds: countKinds(r.unresolved_refs),
          tokens_in: r.tokens_in,
          tokens_out: r.tokens_out,
          cost_usd: r.cost_usd,
          latency_ms: Date.now() - t0,
        },
      );
      const { evidence: _evidence, ...slim } = r;
      return {
        snapshot: { status: res.cached ? 'cached' : 'derived', record: slim },
        record: r,
        promptIntent: toPromptIntent(r),
        prBody: res.prBody,
      };
    } catch (err) {
      const reason = reasonOf(err);
      log.info(`PR intent unavailable — reviewing without it (${reason})`, {
        event: 'intent.failed',
        reason,
      });
      return {
        snapshot: { status: reason === 'no_key' ? 'skipped' : 'failed', reason },
        record: null,
        promptIntent: null,
        prBody: null,
      };
    }
  }

  async derive(workspaceId: string, prId: string, opts: DeriveOptions = {}): Promise<DeriveResult> {
    const t0 = Date.now();
    const { store } = this.deps;
    const ctx = await store.loadPullContext(workspaceId, prId);
    if (!ctx) throw new NotFoundError('Pull request not found');

    const gathered = await this.gather(workspaceId, ctx, opts.diffFiles);
    const normalized = normalizeInputs(gathered.raw);
    const choice = await this.deps.resolveModel(workspaceId);
    const hash = inputHash(normalized, choice.provider, choice.model);

    const view = await store.get(workspaceId, prId);
    const stored = view?.stored ?? null;
    if (!opts.force && stored && stored.inputHash === hash) {
      if (stored.record.head_sha !== gathered.headSha) {
        await store.setHeadSha(workspaceId, prId, gathered.headSha);
        stored.record = { ...stored.record, head_sha: gathered.headSha };
      }
      return { record: stored.record, cached: true, prBody: gathered.body, latencyMs: Date.now() - t0 };
    }

    // Miss (or force): one structured classifier call.
    let llm: LLMProvider;
    try {
      llm = await this.deps.llm(choice.provider);
    } catch (err) {
      if (err instanceof AppError) throw err; // ConfigError (no key) etc.
      throw new IntentError('llm_error', { cause: err });
    }
    const prompt = buildIntentPrompt(normalized, this.deps.countTokens);
    const sessionId = `${ctx.repo.fullName}#${ctx.pull.number}:intent`;
    opts.onPrompt?.({ provider: choice.provider, model: choice.model, sessionId, sections: prompt.sections });
    let result;
    try {
      result = await llm.completeStructured({
        model: choice.model,
        schema: IntentDerivation,
        schemaName: 'IntentDerivation',
        messages: prompt.messages,
        maxRetries: 1,
        timeoutMs: INTENT_TIMEOUT_MS,
        temperature: 0,
        sessionId,
      });
    } catch (err) {
      throw new IntentError(isTimeout(err) ? 'timeout' : isSchema(err) ? 'schema_error' : 'llm_error', {
        cause: err,
      });
    }

    const fin = finalizeIntent(result.data, normalized);
    const derivedAt = this.now();
    await store.upsert(workspaceId, prId, {
      ...fin,
      inputHash: hash,
      headSha: gathered.headSha,
      provider: choice.provider,
      model: choice.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      costUsd: result.costUsd,
      derivedAt,
    });
    const record: PrIntentRecord = {
      pr_id: prId,
      ...fin,
      head_sha: gathered.headSha,
      provider: choice.provider,
      model: choice.model,
      tokens_in: result.tokensIn,
      tokens_out: result.tokensOut,
      cost_usd: result.costUsd,
      derived_at: derivedAt.toISOString(),
    };
    return { record, cached: false, prBody: gathered.body, latencyMs: Date.now() - t0 };
  }

  // ---------------------------------------------------------------- internals

  private async withBudget<T>(p: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new IntentError('timeout')), INTENT_BUDGET_MS);
    });
    try {
      return await Promise.race([p, timeout]);
    } finally {
      clearTimeout(timer);
      p.catch(() => undefined); // a late failure after the budget must not be unhandled
    }
  }

  /** Collect the raw inputs: GitHub detail (fallback DB), same-repo issues and docs. */
  private async gather(
    workspaceId: string,
    ctx: PullContext,
    diffFiles: DeriveOptions['diffFiles'],
  ): Promise<{ raw: RawIntentInputs; headSha: string; body: string | null }> {
    let github: GitHubClient | null = null;
    try {
      github = await this.deps.github();
    } catch {
      github = null; // no token → DB fallback; issue/doc sources are skipped and recorded
    }
    const repoRef = { owner: ctx.repo.owner, name: ctx.repo.name };

    let title = ctx.pull.title;
    let body = ctx.pull.body;
    let branch = ctx.pull.branch;
    let headSha = ctx.pull.headSha;
    let commits = ctx.commits;
    let files = diffFiles ?? ctx.files;
    if (github) {
      try {
        const d = await github.getPullRequest(repoRef, ctx.pull.number);
        title = d.title;
        body = d.body ?? null;
        branch = d.branch;
        headSha = d.head_sha;
        commits = d.commits.map((c) => c.message);
        if (!diffFiles) {
          files = d.files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions }));
        }
        if ((ctx.pull.body ?? null) !== body) {
          await this.deps.store.setPullBody(workspaceId, ctx.pull.id, body);
        }
      } catch {
        // detail unavailable: keep the persisted values; issues/docs may still be fetched
      }
    }

    const refs = collectRefs({ title, body, branch }, ctx.repo);
    const unresolved: UnresolvedRef[] = [...refs.unresolved];
    const issues: RawIntentInputs['issues'] = [];
    const docs: RawIntentInputs['docs'] = [];

    if (!github) {
      for (const n of refs.issues) unresolved.push({ kind: 'issue_unavailable', ref: `#${n}` });
      for (const p of refs.docs) unresolved.push({ kind: 'doc_unavailable', ref: p });
    } else {
      for (const n of refs.issues) {
        try {
          const i = await github.getIssue(repoRef, n);
          issues.push({ number: n, title: i.title, state: i.state, body: i.body ?? null });
        } catch {
          unresolved.push({ kind: 'issue_unavailable', ref: `#${n}` });
        }
      }
      for (const p of refs.docs) {
        try {
          // Always the PR head SHA: a plan added in this PR exists only there.
          const f = await github.getFileContent(repoRef, p, headSha);
          if (!f) unresolved.push({ kind: 'doc_unavailable', ref: p });
          else if (f.size > MAX_DOC_RAW_BYTES) unresolved.push({ kind: 'doc_too_large', ref: p });
          else docs.push({ path: p, content: f.content });
        } catch {
          unresolved.push({ kind: 'doc_unavailable', ref: p });
        }
      }
    }

    return {
      raw: {
        title,
        body,
        branch,
        commits,
        files,
        issues,
        docs,
        unresolved: unresolved.slice(0, MAX_UNRESOLVED),
      },
      headSha,
      body,
    };
  }
}

function countKinds(refs: UnresolvedRef[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of refs) out[r.kind] = (out[r.kind] ?? 0) + 1;
  return out;
}
