import { describe, it, expect } from "vitest";
import { diffLines, diffStats } from "./helpers";

describe("diffLines", () => {
  it("marks identical text as unchanged", () => {
    expect(diffLines("a\nb", "a\nb")).toEqual([
      { kind: "same", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });

  it("finds added, removed and kept lines via LCS", () => {
    const d = diffLines("a\nb\nc\nd", "a\nc\nd\ne");
    expect(d).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "same", text: "c" },
      { kind: "same", text: "d" },
      { kind: "add", text: "e" },
    ]);
    expect(diffStats(d)).toEqual({ added: 1, removed: 1 });
  });

  it("handles a replaced line and empty input", () => {
    expect(diffStats(diffLines("x", "y"))).toEqual({ added: 1, removed: 1 });
    expect(diffLines("", "a")).toEqual([
      { kind: "del", text: "" },
      { kind: "add", text: "a" },
    ]);
  });
});
