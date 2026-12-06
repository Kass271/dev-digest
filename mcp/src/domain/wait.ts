import type { DevDigestApi } from '../api/client.js';
import type { RunSummaryDto } from '../api/schemas.js';
import { POLL_INTERVAL_MS } from '../config.js';

/**
 * Polls `GET /pulls/:id/runs` until every watched run is terminal, the budget
 * runs out, or the caller aborts. Polling (not SSE) because `agent_runs.status`
 * is durable while the SSE replay buffer is in memory (plan §3.3). The clock
 * and sleep are injected so tests run instantly.
 */

export type RunState = 'running' | 'done' | 'failed' | 'cancelled';

export function normalizeStatus(status: string | null | undefined): RunState {
  switch (status) {
    case 'done':
    case 'failed':
    case 'cancelled':
      return status;
    default:
      // null, 'running', 'queued' or anything new: not finished yet.
      return 'running';
  }
}

export interface WatchedRun {
  run_id: string;
  state: RunState;
  /** The latest row from the API, if it is in the list yet. */
  row: RunSummaryDto | undefined;
}

export interface WaitOptions {
  budgetMs: number;
  intervalMs?: number;
  signal?: AbortSignal | undefined;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface WaitResult {
  runs: WatchedRun[];
  allTerminal: boolean;
}

export const abortableSleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

export async function waitForRuns(
  api: DevDigestApi,
  prId: string,
  runIds: readonly string[],
  opts: WaitOptions,
): Promise<WaitResult> {
  const interval = opts.intervalMs ?? POLL_INTERVAL_MS;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? abortableSleep;
  const deadline = now() + Math.max(0, opts.budgetMs);

  for (;;) {
    const rows = await api.listRuns(prId, opts.signal);
    const runs = runIds.map((id): WatchedRun => {
      const row = rows.find((r) => r.run_id === id);
      return { run_id: id, state: normalizeStatus(row?.status), row };
    });
    const allTerminal = runs.every((r) => r.state !== 'running');
    if (allTerminal || now() + interval > deadline) return { runs, allTerminal };
    await sleep(interval, opts.signal);
  }
}
