/** CostBreakdownModal helpers — the totalling rule (client/Specs/run-cost.md rev 2). */
import { describe, it, expect } from "vitest";
import type { RunSummary } from "@devdigest/shared";
import { summarizeRunCosts, kTokens } from "./helpers";

const run = (over: Partial<RunSummary>): RunSummary =>
  ({
    run_id: "r", agent_name: "General Reviewer", model: "m", ran_at: null, status: "done",
    error: null, duration_ms: 1, tokens_in: 1000, tokens_out: 100, cost_usd: 0.01, ...over,
  }) as RunSummary;

describe("summarizeRunCosts", () => {
  it("sums only successful runs with a known cost", () => {
    const s = summarizeRunCosts([
      run({ cost_usd: 0.014 }),
      run({ cost_usd: 0.02 }),
      run({ status: "failed", cost_usd: 0.5 }),
      run({ status: "running", cost_usd: 0.7 }),
    ]);
    expect(s.total).toBeCloseTo(0.034, 10);
    expect(s).toMatchObject({ doneCount: 2, unknownCount: 0, excludedCount: 2 });
  });

  it("counts successful runs with an unknown cost without summing them", () => {
    const s = summarizeRunCosts([run({ cost_usd: 0.01 }), run({ cost_usd: null })]);
    expect(s.total).toBeCloseTo(0.01, 10);
    expect(s).toMatchObject({ doneCount: 2, unknownCount: 1, excludedCount: 0 });
  });

  it("has no total when no successful run has a known cost", () => {
    expect(summarizeRunCosts([run({ cost_usd: null })]).total).toBeNull();
    expect(summarizeRunCosts([]).total).toBeNull();
    expect(summarizeRunCosts([run({ status: "failed" })])).toMatchObject({ total: null, excludedCount: 1 });
  });
});

describe("kTokens", () => {
  it("formats thousands with one decimal, null as an em-dash", () => {
    expect(kTokens(4100)).toBe("4.1K");
    expect(kTokens(null)).toBe("—");
  });
});
