import { describe, it, expect } from "vitest";
import type { OnboardingTourResponse } from "@devdigest/shared";
import { metaKey, repoShortName, showIndexHint } from "./helpers";

describe("OnboardingTourView helpers", () => {
  it("repoShortName keeps the part after the owner", () => {
    expect(repoShortName("acme/payments-api")).toBe("payments-api");
    expect(repoShortName("plain")).toBe("plain");
  });

  it("metaKey leaves the count out only when unknown", () => {
    expect(metaKey(null)).toBe("header.metaRefreshed");
    expect(metaKey(0)).toBe("header.metaWithFiles");
  });

  it("showIndexHint needs a stale tour and no running generation", () => {
    const stale = { tour: {}, generating: false, index_changed: true } as OnboardingTourResponse;
    expect(showIndexHint(stale, false)).toBe(true);
    expect(showIndexHint(stale, true)).toBe(false);
    expect(showIndexHint({ ...stale, generating: true }, false)).toBe(false);
    expect(showIndexHint({ ...stale, index_changed: false }, false)).toBe(false);
    expect(showIndexHint({ ...stale, tour: null }, false)).toBe(false);
  });
});
