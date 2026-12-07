import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import { diffTotals, groupFilesByRole, latestReview, sortBySeverity } from "./helpers";

const file = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions, patch: "" }) as unknown as PrFile;
const review = (id: string, kind: "summary" | "review") => ({ id, kind, findings: [] }) as unknown as ReviewRecord;
const finding = (id: string, severity: string) => ({ id, severity }) as unknown as FindingRecord;

describe("latestReview", () => {
  it("skips summaries and older reviews", () => {
    expect(latestReview([review("s", "summary"), review("new", "review"), review("old", "review")])?.id).toBe("new");
  });
  it("undefined without a review", () => {
    expect(latestReview([review("s", "summary")])).toBeUndefined();
    expect(latestReview(undefined)).toBeUndefined();
  });
});

describe("sortBySeverity", () => {
  it("most severe first, input untouched", () => {
    const input = [finding("i", "INFO"), finding("c", "CRITICAL"), finding("w", "WARNING")];
    expect(sortBySeverity(input).map((f) => f.id)).toEqual(["c", "w", "i"]);
    expect(input[0]!.id).toBe("i");
  });
});

describe("groupFilesByRole", () => {
  const smart: SmartDiff = {
    groups: [
      { role: "core", files: [{ path: "b.ts", additions: 1, deletions: 0, finding_lines: [] }, { path: "a.ts", additions: 1, deletions: 0, finding_lines: [] }] },
      { role: "tests", files: [{ path: "a.test.ts", additions: 1, deletions: 0, finding_lines: [] }] },
    ],
    split_suggestion: { too_big: false, total_lines: 3, proposed_splits: [] },
  };
  it("follows smart-diff group/file order and keeps pr.files data", () => {
    const files = [file("a.test.ts"), file("a.ts"), file("b.ts")];
    const { groups, unmatched } = groupFilesByRole(files, smart);
    expect(groups.map((g) => g.role)).toEqual(["core", "tests"]);
    expect(groups[0]!.files.map((f) => f.path)).toEqual(["b.ts", "a.ts"]);
    expect(groups[0]!.files[0]).toBe(files[2]);
    expect(unmatched).toEqual([]);
  });
  it("puts files unknown to the smart diff in unmatched", () => {
    const { unmatched } = groupFilesByRole([file("a.ts"), file("zzz.ts")], smart);
    expect(unmatched.map((f) => f.path)).toEqual(["zzz.ts"]);
  });
  it("everything is unmatched without smart data", () => {
    const files = [file("a.ts")];
    expect(groupFilesByRole(files, undefined)).toEqual({ groups: [], unmatched: files });
  });
});

describe("diffTotals", () => {
  it("sums additions and deletions", () => {
    expect(diffTotals([file("a", 2, 1), file("b", 3, 4)])).toEqual({ additions: 5, deletions: 5 });
  });
});
