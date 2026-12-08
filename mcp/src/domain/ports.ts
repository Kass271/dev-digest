import type { ActiveRun, Agent, Blast, Convention, PrMeta, Repo, Review, RunSummary, StartRunResult } from './model.js';

/**
 * Outbound port: what the domain and the tools need from DevDigest. The HTTP
 * adapter `api/client.ts` (`DevDigestApi`) implements it; tests may pass any
 * object that does. The domain never imports the adapter.
 */
export interface ReviewApiPort {
  listAgents(signal?: AbortSignal): Promise<Agent[]>;
  listRepos(signal?: AbortSignal): Promise<Repo[]>;
  /** Re-lists the repo's PRs (syncs from GitHub) — the only route that updates `head_sha`. */
  listPulls(repoId: string, signal?: AbortSignal): Promise<PrMeta[]>;
  /** Refreshes the PR's files/commits; the result is not used. */
  warmPull(prId: string, signal?: AbortSignal): Promise<void>;
  startReview(prId: string, target: StartTarget, signal?: AbortSignal): Promise<StartRunResult>;
  activeRuns(prId: string, signal?: AbortSignal): Promise<ActiveRun[]>;
  /** All runs of a PR, newest first. */
  listRuns(prId: string, signal?: AbortSignal): Promise<RunSummary[]>;
  listReviews(prId: string, signal?: AbortSignal): Promise<Review[]>;
  listConventions(repoId: string, signal?: AbortSignal): Promise<Convention[]>;
  /** Blast radius of the PR's changed files (repo-intel read, no LLM). */
  getBlast(prId: string, signal?: AbortSignal): Promise<Blast>;
}

export type StartTarget = { agentId: string } | { all: true };

/**
 * Port error contract: an adapter signals "the resource does not exist (any
 * more)" by rejecting with an error whose `isNotFound` is `true`.
 */
export function isNotFoundError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { isNotFound?: unknown }).isNotFound === true;
}

/**
 * Port error contract: the API answered and refused the request (HTTP 4xx), so
 * nothing was created. Timeouts, network errors and 5xx are NOT rejections: the
 * server may already have started work.
 */
export function isRejectedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { isRejected?: unknown }).isRejected === true;
}
