import { describe, it, expect } from "vitest";
import { PROJECT_CONTEXT_LIMITS as SHARED_LIMITS } from "@devdigest/shared";
import { PROJECT_CONTEXT_LIMITS, estimateDocTokens, fmt } from "./project-context";

describe("project-context helpers", () => {
  it("client PROJECT_CONTEXT_LIMITS mirror stays in sync with @devdigest/shared", () => {
    expect(PROJECT_CONTEXT_LIMITS).toEqual(SHARED_LIMITS);
  });

  it("estimates document tokens as chars / 4, rounded up", () => {
    expect(estimateDocTokens(0)).toBe(0);
    expect(estimateDocTokens(1)).toBe(1);
    expect(estimateDocTokens(1_200)).toBe(300);
    expect(estimateDocTokens(1_201)).toBe(301);
  });

  it("groups digits the en-US way", () => {
    expect(fmt(60_000)).toBe("60,000");
  });
});
