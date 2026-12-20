import { describe, it, expect } from "vitest";
import { ONBOARDING_LIMITS, ONBOARDING_SECTION_IDS } from "@devdigest/shared";
import { ApiError } from "./api";
import {
  ONBOARDING_ESTIMATED_TOKENS,
  ONBOARDING_POLL_MS,
  ONBOARDING_SECTIONS,
  onboardingErrorKey,
} from "./onboarding";

describe("onboarding helpers", () => {
  it("client mirrors stay in sync with @devdigest/shared", () => {
    expect(ONBOARDING_POLL_MS).toBe(ONBOARDING_LIMITS.POLL_MS);
    expect(ONBOARDING_ESTIMATED_TOKENS).toBe(ONBOARDING_LIMITS.ESTIMATED_TOKENS);
    expect(ONBOARDING_SECTIONS.map((s) => s.id)).toEqual([...ONBOARDING_SECTION_IDS]);
  });

  it.each([
    [404, "not_found", "errors.notFound"],
    [409, "repo_not_indexed", "errors.notIndexed"],
    [409, "onboarding_in_progress", null],
    [409, "something_else", "loadError.title"],
    [429, undefined, "errors.rateLimited"],
    [502, "external_service_error", "errors.generationFailed"],
    [500, "config_error", "errors.missingKey"],
    [500, "internal_error", "loadError.title"],
  ])("maps %i %s to %s", (status, code, key) => {
    expect(onboardingErrorKey(new ApiError("x", status, code))).toBe(key);
  });

  it("falls back to the load error title for a non-API error", () => {
    expect(onboardingErrorKey(new Error("boom"))).toBe("loadError.title");
  });
});
