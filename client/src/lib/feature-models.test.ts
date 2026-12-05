import { describe, it, expect } from "vitest";
import { FEATURE_MODELS as SHARED_FEATURE_MODELS } from "@devdigest/shared";
import { FEATURE_MODELS } from "./feature-models";

describe("feature-models mirror", () => {
  it("stays in sync with the shared FEATURE_MODELS registry", () => {
    expect(FEATURE_MODELS).toEqual(SHARED_FEATURE_MODELS);
  });

  it("review_intent defaults to the cheap OpenRouter model", () => {
    const def = FEATURE_MODELS.find((m) => m.id === "review_intent");
    expect(def?.defaultProvider).toBe("openrouter");
    expect(def?.defaultModel).toBe("deepseek/deepseek-v4-flash");
  });
});
