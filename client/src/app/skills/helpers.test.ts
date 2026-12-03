import { describe, it, expect } from "vitest";
import type { Skill } from "@devdigest/shared";
import { filterSkills } from "./helpers";

const sk = (name: string, description = ""): Skill =>
  ({ id: name, name, description, type: "custom", source: "manual", body: "", enabled: true, version: 1, needs_vetting: false }) as Skill;

describe("filterSkills", () => {
  it("matches name or description and keeps order", () => {
    const list = [sk("a-rule", "checks SQL"), sk("b-rule"), sk("c-sql")];
    expect(filterSkills(list, "sql").map((x) => x.name)).toEqual(["a-rule", "c-sql"]);
    expect(filterSkills(list, "  ")).toHaveLength(3);
  });
});
