import type { RunSummary } from "@devdigest/shared";

export type RunCostSummary = {
  /** Sum of the known costs of successful runs; null when none is known. */
  total: number | null;
  /** Successful (status "done") runs. */
  doneCount: number;
  /** Successful runs whose cost is unknown: counted, not summed. */
  unknownCount: number;
  /** Failed, running or cancelled runs: listed, but not in the total. */
  excludedCount: number;
};

/**
 * Same rule as the PR-list Cost column (server/Specs/run-cost.md rev 2): the
 * total covers SUCCESSFUL runs only, and unknown costs are never estimated.
 */
export function summarizeRunCosts(runs: RunSummary[]): RunCostSummary {
  const done = runs.filter((r) => r.status === "done");
  const known = done.filter((r) => r.cost_usd != null);
  return {
    total: known.length > 0 ? known.reduce((sum, r) => sum + (r.cost_usd ?? 0), 0) : null,
    doneCount: done.length,
    unknownCount: done.length - known.length,
    excludedCount: runs.length - done.length,
  };
}

/** Token count as "4.1K"; null ⇒ em-dash. */
export function kTokens(n: number | null): string {
  return n == null ? "—" : `${(n / 1000).toFixed(1)}K`;
}
