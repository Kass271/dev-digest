import type { ReviewApiPort, StartTarget } from '../domain/ports.js';
import * as z from 'zod';
import { HTTP_SYNC_TIMEOUT_MS, HTTP_TIMEOUT_MS } from '../config.js';
import { errors, type ApiFailureKind, type ToolError } from '../errors.js';
import {
  ActiveRunDto,
  AgentDto,
  ConventionDto,
  PrMetaDto,
  RepoDto,
  ReviewDto,
  RunSummaryDto,
  StartRunResponse,
  BlastDto,
} from './schemas.js';

/**
 * DevDigest REST client — the ONLY module that does network I/O (plan §3.1).
 * Every failure becomes an `ApiError`; `toToolError()` maps it to the catalog.
 * 5xx bodies are never read: their text may carry driver/GitHub messages
 * (server/Insights.md 2026-12-01, `server/src/app.ts:202-206`).
 */

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export type ApiErrorKind = 'unreachable' | 'timeout' | 'http' | 'bad_shape';

export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    readonly kind: ApiErrorKind,
    /** MCP-side constant describing the operation, e.g. "listing PRs". */
    readonly step: string,
    readonly status?: number,
  ) {
    super(`${kind}${status !== undefined ? ` ${status}` : ''} while ${step}`);
  }

  get isNotFound(): boolean {
    return this.kind === 'http' && this.status === 404;
  }

  /** The API answered 4xx: the request was refused, nothing was created. */
  get isRejected(): boolean {
    return this.kind === 'http' && this.status !== undefined && this.status >= 400 && this.status < 500;
  }
}

/** Map an `ApiError` to the catalog (plan §5.7). 404 is handled by callers first. */
export function toToolError(err: ApiError, apiUrl: string): ToolError {
  if (err.kind === 'unreachable' || err.kind === 'timeout') return errors.apiUnreachable(apiUrl, err.step);
  if (err.kind === 'bad_shape') return errors.apiError(err.step, 'bad_shape');
  const status = err.status ?? 0;
  if (status === 429) return errors.apiRateLimited();
  let kind: ApiFailureKind = 'server';
  if (status === 403) kind = 'forbidden';
  else if (status >= 400 && status < 500) kind = 'rejected';
  return errors.apiError(err.step, kind, status);
}

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  syncTimeoutMs?: number;
}

interface RequestOptions<T> {
  method?: 'GET' | 'POST';
  body?: unknown;
  schema: z.ZodType<T>;
  step: string;
  timeoutMs: number;
  signal?: AbortSignal | undefined;
}

export class DevDigestApi implements ReviewApiPort {
  readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly syncTimeoutMs: number;

  constructor(opts: ApiClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = opts.timeoutMs ?? HTTP_TIMEOUT_MS;
    this.syncTimeoutMs = opts.syncTimeoutMs ?? HTTP_SYNC_TIMEOUT_MS;
  }

  health(signal?: AbortSignal): Promise<unknown> {
    return this.request('/health', { schema: z.unknown(), step: 'checking API health', timeoutMs: this.timeoutMs, signal });
  }

  listAgents(signal?: AbortSignal): Promise<AgentDto[]> {
    return this.request('/agents', { schema: z.array(AgentDto), step: 'listing agents', timeoutMs: this.timeoutMs, signal });
  }

  listRepos(signal?: AbortSignal): Promise<RepoDto[]> {
    return this.request('/repos', { schema: z.array(RepoDto), step: 'listing repos', timeoutMs: this.timeoutMs, signal });
  }

  /** Syncs the PR list from GitHub when a token is configured — the only route that updates head_sha. */
  listPulls(repoId: string, signal?: AbortSignal): Promise<PrMetaDto[]> {
    return this.request(`/repos/${seg(repoId)}/pulls`, {
      schema: z.array(PrMetaDto),
      step: 'listing PRs',
      timeoutMs: this.syncTimeoutMs,
      signal,
    });
  }

  /** Refreshes the PR's files/commits like opening the PR page; the response is discarded. */
  async warmPull(prId: string, signal?: AbortSignal): Promise<void> {
    await this.request(`/pulls/${seg(prId)}`, {
      schema: z.unknown(),
      step: 'refreshing the PR',
      timeoutMs: this.syncTimeoutMs,
      signal,
    });
  }

  startReview(prId: string, target: StartTarget, signal?: AbortSignal): Promise<StartRunResponse> {
    return this.request(`/pulls/${seg(prId)}/review`, {
      method: 'POST',
      body: target,
      schema: StartRunResponse,
      step: 'starting the review',
      timeoutMs: this.timeoutMs,
      signal,
    });
  }

  activeRuns(prId: string, signal?: AbortSignal): Promise<ActiveRunDto[]> {
    return this.request(`/pulls/${seg(prId)}/runs/active`, {
      schema: z.array(ActiveRunDto),
      step: 'checking active runs',
      timeoutMs: this.timeoutMs,
      signal,
    });
  }

  /** All runs of a PR, newest first. */
  listRuns(prId: string, signal?: AbortSignal): Promise<RunSummaryDto[]> {
    return this.request(`/pulls/${seg(prId)}/runs`, {
      schema: z.array(RunSummaryDto),
      step: 'reading run status',
      timeoutMs: this.timeoutMs,
      signal,
    });
  }

  listReviews(prId: string, signal?: AbortSignal): Promise<ReviewDto[]> {
    return this.request(`/pulls/${seg(prId)}/reviews`, {
      schema: z.array(ReviewDto),
      step: 'reading findings',
      timeoutMs: this.timeoutMs,
      signal,
    });
  }

  listConventions(repoId: string, signal?: AbortSignal): Promise<ConventionDto[]> {
    return this.request(`/repos/${seg(repoId)}/conventions`, {
      schema: z.array(ConventionDto),
      step: 'reading conventions',
      timeoutMs: this.timeoutMs,
      signal,
    });
  }

  getBlast(prId: string, signal?: AbortSignal): Promise<BlastDto> {
    return this.request(`/pulls/${seg(prId)}/blast`, {
      schema: BlastDto,
      step: 'reading the blast radius',
      timeoutMs: this.timeoutMs,
      signal,
    });
  }

  private async request<T>(path: string, opts: RequestOptions<T>): Promise<T> {
    const timeout = AbortSignal.timeout(opts.timeoutMs);
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
    // redirect: 'error' — never follow a 3xx off the loopback API origin.
    const init: RequestInit = { method: opts.method ?? 'GET', signal, redirect: 'error', headers: { accept: 'application/json' } };
    if (opts.body !== undefined) {
      init.body = JSON.stringify(opts.body);
      init.headers = { accept: 'application/json', 'content-type': 'application/json' };
    }

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    } catch (err) {
      // Caller cancellation propagates as-is (the tool stops); our own timeout is a failure.
      if (opts.signal?.aborted) throw opts.signal.reason ?? err;
      if (timeout.aborted) throw new ApiError('timeout', opts.step);
      throw new ApiError('unreachable', opts.step);
    }

    if (!res.ok) {
      // Never read the body: 5xx text may contain driver or GitHub messages.
      await res.body?.cancel().catch(() => undefined);
      throw new ApiError('http', opts.step, res.status);
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch (err) {
      // The signal still covers the body read: classify like the fetch above.
      if (opts.signal?.aborted) throw opts.signal.reason ?? err;
      if (timeout.aborted) throw new ApiError('timeout', opts.step);
      throw new ApiError('bad_shape', opts.step, res.status);
    }
    const parsed = opts.schema.safeParse(json);
    if (!parsed.success) throw new ApiError('bad_shape', opts.step, res.status);
    return parsed.data;
  }
}

/** Path segment encoding for ids that came from the API (defence in depth). */
function seg(id: string): string {
  return encodeURIComponent(id);
}
