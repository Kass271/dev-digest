import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import type { SkillDetail } from "@devdigest/shared";
import { renderWithProviders } from "../../../../../../../test/render";
import { StatsTab } from "./StatsTab";

afterEach(cleanup);

const SKILL: SkillDetail = {
  id: "s1",
  name: "r",
  description: "",
  type: "rubric",
  source: "manual",
  body: "b",
  enabled: true,
  version: 1,
  needs_vetting: false,
  used_by: [{ agent_id: "a1", name: "Security Reviewer" }],
};

describe("StatsTab", () => {
  it("lists the agents using the skill with links to them", () => {
    renderWithProviders(<StatsTab skill={SKILL} />);
    expect(screen.getByText("USED BY")).toBeInTheDocument();
    expect(screen.getByText("Security Reviewer")).toBeInTheDocument();
    expect(screen.getByText("Open").closest("a")).toHaveAttribute("href", "/agents/a1?tab=skills");
  });

  it("shows an empty state when unused", () => {
    renderWithProviders(<StatsTab skill={{ ...SKILL, used_by: [] }} />);
    expect(screen.getByText("No usage yet")).toBeInTheDocument();
  });
});
