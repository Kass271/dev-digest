import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { conflictVersion, validateDraft } from "./helpers";

const ok = { name: "pr-quality-rubric", description: "d", type: "rubric", body: "# Rule" } as Parameters<typeof validateDraft>[0];

describe("ConfigTab helpers", () => {
  it("validateDraft: a valid draft has no errors", () => {
    expect(validateDraft(ok, "", false)).toEqual({});
  });

  it("validateDraft: the version note is checked only when the body changed", () => {
    const long = "n".repeat(201);
    expect(validateDraft(ok, long, false).versionNote).toBeUndefined();
    expect(validateDraft(ok, long, true).versionNote).toBe("versionNoteTooLong");
    expect(validateDraft(ok, "n".repeat(200), true).versionNote).toBeUndefined();
  });

  it("validateDraft: reuses the shared field rules (name/body)", () => {
    const errs = validateDraft({ ...ok, name: "Bad Name", body: "" }, "", false);
    expect(errs.name).toBe("nameInvalid");
    expect(errs.body).toBe("bodyEmpty");
  });

  it("conflictVersion: only a 409 version_conflict with a numeric current_version", () => {
    expect(conflictVersion(new ApiError("x", 409, "version_conflict", { current_version: 4 }))).toBe(4);
    expect(conflictVersion(new ApiError("x", 409, "name_taken"))).toBeNull();
    expect(conflictVersion(new ApiError("x", 500, "version_conflict", { current_version: 4 }))).toBeNull();
    expect(conflictVersion(new ApiError("x", 409, "version_conflict", { current_version: "4" }))).toBeNull();
    expect(conflictVersion(new ApiError("x", 409, "version_conflict"))).toBeNull();
    expect(conflictVersion(new Error("plain"))).toBeNull();
  });
});
