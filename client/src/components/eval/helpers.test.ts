import { describe, it, expect } from "vitest";
import {
  caseFlips,
  configDiffs,
  formatAmountDelta,
  formatDateTime,
  formatFractionDelta,
  formatPercent,
  formatPoints,
  lineDiff,
  orderRuns,
  pointsBetween,
} from "./helpers";
import type { EvalCaseResult } from "@devdigest/shared";

const res = (case_id: string, status: EvalCaseResult["status"]) =>
  ({ case_id, case_name: case_id, case_deleted: false, status }) as EvalCaseResult;

describe("formatting", () => {
  it("formats percent and null", () => {
    expect(formatPercent(0.82)).toBe("82%");
    expect(formatPercent(null)).toBeNull();
  });
  it("formats point deltas", () => {
    expect(formatPoints(pointsBetween(0.78, 0.82))).toBe("▲4pt");
    expect(formatPoints(pointsBetween(0.93, 0.91))).toBe("▼2pt");
    expect(formatPoints(0)).toBe("0pt");
    expect(formatFractionDelta(null)).toBeNull();
    expect(formatFractionDelta(0.04)).toBe("▲4pt");
  });
  it("formats cost deltas and null", () => {
    expect(formatAmountDelta(0.21, 0.23)).toBe("▲0.02");
    expect(formatAmountDelta(null, 0.23)).toBeNull();
  });
  it("formats date and time in UTC", () => {
    expect(formatDateTime("2026-05-29T09:14:00.000Z", "UTC")).toBe("2026-05-29 09:14");
  });
});

describe("lineDiff", () => {
  it("marks added and removed lines", () => {
    const d = lineDiff("a\nb", "a\nb\nc");
    expect(d).toEqual({
      kind: "diff",
      changed: true,
      lines: [
        { type: "same", text: "a" },
        { type: "same", text: "b" },
        { type: "added", text: "c" },
      ],
    });
  });
  it("reports unchanged", () => {
    expect(lineDiff("x\ny", "x\ny")).toMatchObject({ kind: "diff", changed: false });
  });
  it("replaces a middle line", () => {
    const d = lineDiff("a\nb\nc", "a\nB\nc");
    expect(d.kind === "diff" && d.lines.map((l) => l.type)).toEqual(["same", "removed", "added", "same"]);
  });
  it("refuses more than 2,000 lines per side", () => {
    const big = Array.from({ length: 2001 }, (_, i) => `l${i}`).join("\n");
    expect(lineDiff(big, "x")).toEqual({ kind: "too_large" });
  });
  it("diffs 2,000 x 2,000 fully different lines quickly", () => {
    const a = Array.from({ length: 2000 }, (_, i) => `a${i}`).join("\n");
    const b = Array.from({ length: 2000 }, (_, i) => `b${i}`).join("\n");
    const t0 = performance.now();
    const d = lineDiff(a, b);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(d.kind === "diff" && d.lines).toHaveLength(4000);
  });
});

describe("runs", () => {
  it("orders older first", () => {
    const [a, b] = orderRuns({ started_at: "2026-02-01T00:00:00Z" }, { started_at: "2026-01-01T00:00:00Z" });
    expect(a.started_at < b.started_at).toBe(true);
  });
  it("lists case status flips incl. cases in one run only", () => {
    const flips = caseFlips(
      { results: [res("c1", "failed"), res("c2", "passed"), res("c3", "passed")] },
      { results: [res("c1", "passed"), res("c2", "passed"), res("c4", "error")] },
    );
    expect(flips.map((f) => [f.case_id, f.from, f.to])).toEqual([
      ["c1", "failed", "passed"],
      ["c3", "passed", null],
      ["c4", null, "error"],
    ]);
  });
  it("lists config differences with skill versions", () => {
    const base = { provider: "openai", model: "m", system_prompt: "", strategy: "single", agent_version: 1 };
    const d = configDiffs(
      { ...base, skills: [{ name: "secret-leakage-gate", version: 1 }] },
      { ...base, model: "n", skills: [{ name: "secret-leakage-gate", version: 2 }] },
    );
    expect(d).toEqual([
      { field: "model", changes: ["m → n"] },
      { field: "skills", changes: ["secret-leakage-gate v1 → v2"] },
    ]);
  });
});
