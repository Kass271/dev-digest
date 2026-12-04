import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { Skill } from "@devdigest/shared";
import { renderWithProviders } from "../../../../test/render";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1",
  name: "pr-quality-rubric",
  description: "Scores PR hygiene",
  type: "rubric",
  source: "manual",
  body: "# Rubric",
  enabled: true,
  version: 3,
  needs_vetting: false,
  used_by_count: 0,
};

describe("SkillCard", () => {
  it("renders the name, type pill and source", () => {
    renderWithProviders(<SkillCard skill={SKILL} />);
    expect(screen.getByText("pr-quality-rubric")).toBeInTheDocument();
    expect(screen.getByText("rubric")).toBeInTheDocument();
    expect(screen.getByText("Manual")).toBeInTheDocument();
    expect(screen.queryByText("needs vetting")).not.toBeInTheDocument();
  });

  it("shows the version badge and the agent count, including 0", () => {
    renderWithProviders(<SkillCard skill={SKILL} />);
    expect(screen.getByTestId("skill-card-version")).toHaveTextContent("v3");
    expect(screen.getByText("0 agents")).toBeInTheDocument();
  });

  it("treats a missing used_by_count as 0 agents", () => {
    renderWithProviders(<SkillCard skill={{ ...SKILL, used_by_count: undefined }} />);
    expect(screen.getByText("0 agents")).toBeInTheDocument();
  });

  it("the toggle calls onToggle without selecting the card", () => {
    const onToggle = vi.fn();
    const onClick = vi.fn();
    renderWithProviders(<SkillCard skill={SKILL} onToggle={onToggle} onClick={onClick} />);
    fireEvent.click(screen.getByRole("switch", { name: "Enable pr-quality-rubric" }));
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("shows the needs-vetting badge and the agents footer when they apply", () => {
    renderWithProviders(
      <SkillCard
        skill={{ ...SKILL, source: "imported_file", enabled: false, needs_vetting: true, used_by_count: 2 }}
      />,
    );
    expect(screen.getByText("needs vetting")).toBeInTheDocument();
    expect(screen.getByText("Imported file")).toBeInTheDocument();
    expect(screen.getByText("2 agents")).toBeInTheDocument();
  });

  it("uses the singular for one agent", () => {
    renderWithProviders(<SkillCard skill={{ ...SKILL, used_by_count: 1 }} />);
    expect(screen.getByText("1 agent")).toBeInTheDocument();
  });
});
