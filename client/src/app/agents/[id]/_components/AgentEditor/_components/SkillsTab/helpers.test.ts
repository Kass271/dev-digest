import { describe, it, expect } from "vitest";
import type { Skill } from "@devdigest/shared";
import { displayRows, moveBefore, moveId, skillBudget, toggleId, uniqueIds } from "./helpers";

const sk = (id: string, body = "", enabled = true): Skill =>
  ({ id, name: id, description: "", type: "custom", source: "manual", body, enabled, version: 1, needs_vetting: false }) as Skill;

describe("SkillsTab helpers", () => {
  it("toggles, dedupes and reorders ids", () => {
    expect(toggleId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleId(["a", "b"], "a")).toEqual(["b"]);
    expect(uniqueIds(["a", "b", "a"])).toEqual(["a", "b"]);
    expect(moveId(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(moveId(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveBefore(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveBefore(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
  });

  it("puts checked skills first in link order", () => {
    expect(displayRows([sk("a"), sk("b"), sk("c")], ["c", "a"]).map((x) => x.id)).toEqual(["c", "a", "b"]);
  });

  it("counts only enabled checked skills in the budget", () => {
    const b = skillBudget([sk("a", "x".repeat(400)), sk("b", "y".repeat(100), false), sk("c", "z")], ["a", "b"]);
    expect(b).toEqual({ count: 1, chars: 400, tokens: 100, overChars: false });
    expect(skillBudget([sk("a", "x".repeat(40_001))], ["a"]).overChars).toBe(true);
  });
});
