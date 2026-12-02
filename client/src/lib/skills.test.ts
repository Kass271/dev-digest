import { describe, it, expect } from "vitest";
import { SKILL_LIMITS as SHARED_SKILL_LIMITS } from "@devdigest/shared";
import { SKILL_LIMITS, estimateTokens, isValidSkillName, slugifySkillName, validateSkillFields } from "./skills";

describe("skills helpers", () => {
  it("estimates tokens as chars / 4", () => {
    expect(estimateTokens("abcdefgh")).toBe(2);
    expect(estimateTokens(40_000)).toBe(10_000);
  });

  it("slugifies a heading into a valid skill name", () => {
    expect(slugifySkillName("PR Quality Rubric!")).toBe("pr-quality-rubric");
    expect(slugifySkillName("  --Hello  World-- ")).toBe("hello-world");
    expect(isValidSkillName(slugifySkillName("x".repeat(100)))).toBe(true);
  });

  it("validates names against the shared pattern", () => {
    expect(isValidSkillName("no-then-chains")).toBe(true);
    expect(isValidSkillName("Bad Name")).toBe(false);
    expect(isValidSkillName("-leading")).toBe(false);
  });

  it("client SKILL_LIMITS mirror stays in sync with @devdigest/shared", () => {
    expect(SKILL_LIMITS).toEqual(SHARED_SKILL_LIMITS);
  });

  it("validateSkillFields applies the name / description / body rules", () => {
    expect(validateSkillFields({ name: "ok-name", description: "", body: "x" })).toEqual({});
    expect(validateSkillFields({ name: "Bad", description: "d".repeat(501), body: " " })).toEqual({
      name: "nameInvalid",
      description: "descriptionTooLong",
      body: "bodyEmpty",
    });
    expect(validateSkillFields({ name: "ok", description: "", body: "b".repeat(20_001) })).toEqual({
      body: "bodyTooLong",
    });
  });
});
