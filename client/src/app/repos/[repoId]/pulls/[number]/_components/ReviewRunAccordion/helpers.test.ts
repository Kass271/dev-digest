/** ReviewRunAccordion helpers — severity counters and filter (client/Specs/pr-findings.md §2). */
import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { countBySeverity, filterBySeverity } from "./helpers";

function finding(o: Partial<FindingRecord>): FindingRecord {
  return {
    id: "f", severity: "WARNING", category: "bug", title: "t", file: "src/a.ts", start_line: 1, end_line: 1,
    rationale: "r", suggestion: null, confidence: 0.9, kind: "finding", trifecta_components: null,
    evidence: null, review_id: "rev", accepted_at: null, dismissed_at: null, ...o,
  };
}

const FINDINGS = [
  finding({ id: "c1", severity: "CRITICAL" }),
  finding({ id: "w1", severity: "WARNING" }),
  finding({ id: "w2", severity: "WARNING", dismissed_at: "2026-12-03T10:00:00.000Z" }),
  finding({ id: "s1", severity: "SUGGESTION" }),
];

describe("countBySeverity", () => {
  it("counts non-dismissed findings per severity", () => {
    expect(countBySeverity(FINDINGS)).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 1 });
  });

  it("is all zero for no findings", () => {
    expect(countBySeverity([])).toEqual({ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 });
  });
});

describe("filterBySeverity", () => {
  it("returns every finding (dismissed included) when no filter is set", () => {
    expect(filterBySeverity(FINDINGS, null)).toBe(FINDINGS);
  });

  it("returns only the non-dismissed findings of the chosen severity, matching the counter", () => {
    expect(filterBySeverity(FINDINGS, "WARNING").map((f) => f.id)).toEqual(["w1"]);
    expect(filterBySeverity(FINDINGS, "CRITICAL").map((f) => f.id)).toEqual(["c1"]);
  });
});
