import { describe, it, expect } from "vitest";
import { checkFile, checkText, nameFromHeading, validateSkillForm } from "./helpers";

describe("CreateSkillDrawer helpers", () => {
  it("accepts only .md / .txt and guards huge files", () => {
    expect(checkFile({ name: "a.MD", size: 10 })).toBeNull();
    expect(checkFile({ name: "a.txt", size: 10 })).toBeNull();
    expect(checkFile({ name: "a.exe", size: 10 })).toEqual({ key: "fileWrongType" });
    expect(checkFile({ name: "a.md", size: 2_000_000 })).toEqual({ key: "fileTooLarge" });
  });

  it("applies the server body limit to the decoded text", () => {
    expect(checkText("a".repeat(20_000))).toBeNull();
    expect(checkText("a".repeat(20_001))).toEqual({ key: "fileTooLong", count: 20_001 });
  });

  it("slugifies the first heading", () => {
    expect(nameFromHeading("text\n## No Then Chains ##\n# Later")).toBe("no-then-chains");
    expect(nameFromHeading("no heading here")).toBe("");
  });

  it("validates name, description and body", () => {
    expect(validateSkillForm({ name: "ok-name", description: "", body: "x" })).toEqual({});
    expect(validateSkillForm({ name: "Bad", description: "d".repeat(501), body: " " })).toEqual({
      name: "nameInvalid",
      description: "descriptionTooLong",
      body: "bodyEmpty",
    });
  });
});
