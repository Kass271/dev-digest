import { describe, it, expect } from "vitest";
import { appendSkeleton, parseDiffFiles, validateDraft, type DraftFields } from "./helpers";

const DIFF = [
  "diff --git a/src/config.ts b/src/config.ts",
  "--- a/src/config.ts",
  "+++ b/src/config.ts",
  "@@ -10,3 +10,4 @@",
  " a",
  "+b",
  " c",
  " d",
].join("\n");

const ok: DraftFields = {
  name: "case-1",
  diff: DIFF,
  prTitle: "",
  prDescription: "",
  expectedText: JSON.stringify([{ kind: "must_find", file: "src/config.ts", start_line: 11 }]),
};
const ctx = { existingNames: [] as string[], caseCount: 0, isNew: true };
const key = (d: Partial<DraftFields>, c = ctx) => validateDraft({ ...ok, ...d }, c)?.key ?? null;

describe("parseDiffFiles", () => {
  it("lists files with +/- counts and new-side hunk ranges", () => {
    expect(parseDiffFiles(DIFF)).toEqual([
      { path: "src/config.ts", additions: 1, deletions: 0, hunks: [[10, 13]] },
    ]);
  });
  it("reads a plain diff without a git header", () => {
    const f = parseDiffFiles("--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a\n+b");
    expect(f).toMatchObject([{ path: "x.ts", additions: 1, deletions: 1 }]);
  });
});

describe("validateDraft", () => {
  it("accepts a valid draft", () => expect(key({})).toBeNull());
  it("reports invalid JSON before anything else", () => {
    expect(key({ expectedText: "[{", name: "" })).toBe("invalidJson");
  });
  it("reports the shape before the rules", () => {
    const r = validateDraft({ ...ok, expectedText: '[{"kind":"must_find","start_line":3}]' }, ctx);
    expect(r).toEqual({ field: "expected", key: "expectationFileRequired", values: { n: 1 } });
  });
  it("applies the server rules in order", () => {
    expect(key({ name: " " })).toBe("nameRequired");
    expect(key({ name: "x".repeat(81) })).toBe("nameTooLong");
    expect(key({ name: "CASE-1" }, { ...ctx, existingNames: ["case-1"] })).toBe("nameDuplicate");
    expect(key({ diff: "x".repeat(100_001) })).toBe("diffTooLarge");
    expect(key({ diff: "hello" })).toBe("invalidDiff");
    expect(key({ expectedText: JSON.stringify([{ kind: "must_find", file: "nope.ts", start_line: 1 }]) })).toBe("expectationFileNotInDiff");
    expect(key({ expectedText: JSON.stringify([{ kind: "must_find", file: "src/config.ts", start_line: 99 }]) })).toBe("expectationOutsideDiff");
    expect(key({ expectedText: JSON.stringify([{ kind: "must_not_flag", file: "src/config.ts", start_line: 99 }]) })).toBeNull();
    expect(key({ expectedText: JSON.stringify([{ kind: "must_find", file: "src/config.ts", start_line: 5, end_line: 4 }]) })).toBe("expectationLineRange");
    expect(key({}, { ...ctx, caseCount: 50 })).toBe("tooManyCases");
  });
  it("answers at once for a huge end_line (no range loop)", () => {
    const t0 = performance.now();
    key({ expectedText: JSON.stringify([{ kind: "must_find", file: "src/config.ts", start_line: 1, end_line: 2_147_483_647 }]) });
    expect(performance.now() - t0).toBeLessThan(300);
  });
  it("handles a 100,000-char worst-case diff in under 300 ms CPU", () => {
    const many = "--- a/f.ts\n+++ b/f.ts\n@@ -1,0 +1,33000 @@\n" + "+a\n".repeat(33_000);
    const single = "--- a/f.ts\n+++ b/f.ts\n@@ -1 +1 @@\n+" + "a".repeat(99_900);
    const huge = "--- a/f.ts\n+++ b/f.ts\n@@ -1 +1,999999999 @@\n+a";
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const c0 = process.cpuUsage();
      for (const diff of [many, single, huge]) validateDraft({ ...ok, diff, expectedText: "[]" }, ctx);
      const c = process.cpuUsage(c0);
      best = Math.min(best, (c.user + c.system) / 1000);
    }
    expect(many.length).toBeLessThanOrEqual(100_000);
    expect(best).toBeLessThan(300);
  });
});

describe("appendSkeleton", () => {
  it("appends one skeleton object", () => {
    expect(JSON.parse(appendSkeleton("[]"))).toHaveLength(1);
    expect(JSON.parse(appendSkeleton(appendSkeleton("[]")))).toHaveLength(2);
  });
});
