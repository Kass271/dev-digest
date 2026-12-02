import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import type { Skill } from "@devdigest/shared";
import { renderWithProviders } from "../../../../../test/render";
import { SkillHeader } from "./SkillHeader";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1",
  name: "secret-leakage-gate",
  description: "",
  type: "security",
  source: "manual",
  body: "b",
  enabled: false,
  version: 4,
  needs_vetting: false,
};

describe("SkillHeader", () => {
  it("shows the mono name, type pill, version and disabled badge", () => {
    renderWithProviders(<SkillHeader skill={SKILL} />);
    expect(screen.getByRole("heading", { name: "secret-leakage-gate" })).toBeInTheDocument();
    expect(screen.getByText("security")).toBeInTheDocument();
    expect(screen.getByText("v4")).toBeInTheDocument();
    expect(screen.getByText("disabled")).toBeInTheDocument();
  });
});
