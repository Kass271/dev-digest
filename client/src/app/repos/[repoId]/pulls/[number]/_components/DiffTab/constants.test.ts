import { describe, it, expect } from "vitest";
import { SmartDiffRole } from "@devdigest/shared";
import { SMART_DIFF_ROLES, ROLE_COLOR } from "./constants";

describe("DiffTab constants", () => {
  it("SMART_DIFF_ROLES mirrors the contract order", () => {
    expect([...SMART_DIFF_ROLES]).toEqual(SmartDiffRole.options);
  });
  it("every role has a colour", () => {
    for (const r of SmartDiffRole.options) expect(ROLE_COLOR[r]).toMatch(/^var\(--/);
  });
});
