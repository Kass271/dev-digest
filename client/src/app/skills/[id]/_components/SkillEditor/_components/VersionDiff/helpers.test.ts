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

  it("keeps a common prefix and suffix as unchanged lines", () => {
    expect(diffLines("h1\nh2\nold\nt1\nt2", "h1\nh2\nnew\nt1\nt2")).toEqual([
      { kind: "same", text: "h1" },
      { kind: "same", text: "h2" },
      { kind: "del", text: "old" },
      { kind: "add", text: "new" },
      { kind: "same", text: "t1" },
      { kind: "same", text: "t2" },
    ]);
  });

  it("falls back to removed + added for a huge changed middle instead of a full LCS table", () => {
    const oldText = Array.from({ length: 20_000 }, (_, i) => `o${i}`).join("\n");
    const newText = Array.from({ length: 20_000 }, (_, i) => `n${i}`).join("\n");
    const t0 = Date.now();
    const d = diffLines(`head\n${oldText}\ntail`, `head\n${newText}\ntail`);
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(d[0]).toEqual({ kind: "same", text: "head" });
    expect(d[d.length - 1]).toEqual({ kind: "same", text: "tail" });
    expect(diffStats(d)).toEqual({ added: 20_000, removed: 20_000 });
    expect(d[1]).toEqual({ kind: "del", text: "o0" });
    expect(d[20_001]).toEqual({ kind: "add", text: "n0" });
  });
});
