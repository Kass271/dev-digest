import { describe, it, expect } from "vitest";
import { activeKeyFor } from "./helpers";

describe("activeKeyFor", () => {
  it("marks Onboarding Tour only on the tour route (AC-17, FR-023)", () => {
    expect(activeKeyFor("/repos/r1/onboarding-tour")).toBe("onboarding-tour");
    expect(activeKeyFor("/repos/r1/onboarding-tour/")).toBe("onboarding-tour");
    expect(activeKeyFor("/repos/r1/pulls")).toBe("pulls");
  });

  it("marks nothing on the add-repository screen (FR-024)", () => {
    expect(activeKeyFor("/onboarding")).toBe("");
  });
});
