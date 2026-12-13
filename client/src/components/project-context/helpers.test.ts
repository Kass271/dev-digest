import { describe, it, expect } from "vitest";
import type { ProjectDocument } from "@devdigest/shared";
import { agentEffective, filterDocs, orderRows, overLimit, selectionSize } from "./helpers";

const doc = (path: string, chars: number | null = 100): ProjectDocument => ({
  path,
  chars,
  source: null,
  used_by_agents: 0,
});

describe("project-context helpers", () => {
  it("filters by a case-insensitive substring of the path (AC-9)", () => {
    const docs = [doc("docs/Spec-A.md"), doc("docs/b.md"), doc("SPEC.md")];
    expect(filterDocs(docs, "spec").map((d) => d.path)).toEqual(["docs/Spec-A.md", "SPEC.md"]);
  });

  it("orders attached rows first, then by path, and keeps missing paths", () => {
    const rows = orderRows([doc("b.md"), doc("a.md"), doc("c.md")], ["c.md", "gone.md"], []);
    expect(rows.map((r) => [r.path, r.doc != null])).toEqual([
      ["c.md", true],
      ["gone.md", false],
      ["a.md", true],
      ["b.md", true],
    ]);
  });

  it("sums current documents only and flags unreadable ones (AC-10)", () => {
    const docs = [doc("a.md", 4001), doc("b.md", 2000), doc("big.md", null)];
    expect(selectionSize(["a.md", "b.md", "gone.md"], docs)).toEqual({ chars: 6001, tokens: 1501, unreadable: false });
    expect(selectionSize(["big.md"], docs).unreadable).toBe(true);
  });

  it("counts a document shared by the agent and a skill once (AC-11)", () => {
    const rows = [
      { skill_id: "s1", paths: ["a.md", "c.md"], missing_paths: [], chars: 0 },
      { skill_id: "off", paths: ["d.md"], missing_paths: [], chars: 0 },
    ];
    expect(agentEffective(["a.md"], ["s1"], rows)).toEqual(["a.md", "c.md"]);
  });

  it("is over above 60,000 chars or with an unreadable document (AC-12)", () => {
    expect(overLimit(60_000, false)).toBe(false);
    expect(overLimit(60_001, false)).toBe(true);
    expect(overLimit(0, true)).toBe(true);
  });
});
