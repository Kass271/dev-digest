import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { Skill } from "@devdigest/shared";
import { renderWithProviders, mockFetch } from "../../../../test/render";
import { SkillsGridView } from "./SkillsGridView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sk = (id: string, name: string, o: Partial<Skill> = {}): Skill => ({
  id,
  name,
  description: `${name} description`,
  type: "rubric",
  source: "manual",
  body: "# b",
  enabled: true,
  version: 1,
  needs_vetting: false,
  used_by_count: 0,
  ...o,
});

const LIST = [sk("s1", "alpha-rule", { version: 2, used_by_count: 3 }), sk("s2", "beta-rule"), sk("s3", "gamma-sql")];

describe("SkillsGridView", () => {
  it("renders every skill as a card in a grid, with version and agent count", async () => {
    mockFetch({ "GET /skills": LIST });
    renderWithProviders(<SkillsGridView onSelect={() => {}} />);
    const grid = await screen.findByTestId("skills-grid");
    expect(grid.style.display).toBe("grid");
    expect(within(grid).getAllByRole("button", { name: /rule|sql/ })).toHaveLength(3);
    const alpha = screen.getByTestId("skill-card-s1");
    expect(alpha).toHaveTextContent("v2");
    expect(alpha).toHaveTextContent("3 agents");
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByText("Add Skill")).toBeInTheDocument();
  });

  it("filters on search and selects a card on click", async () => {
    mockFetch({ "GET /skills": LIST });
    const onSelect = vi.fn();
    renderWithProviders(<SkillsGridView onSelect={onSelect} />);
    await screen.findByText("alpha-rule");
    fireEvent.change(screen.getByLabelText("Search skills…"), { target: { value: "sql" } });
    expect(screen.queryByText("alpha-rule")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("gamma-sql"));
    expect(onSelect).toHaveBeenCalledWith("s3");
  });

  it("shows the empty state when there are no skills", async () => {
    mockFetch({ "GET /skills": [] });
    renderWithProviders(<SkillsGridView onSelect={() => {}} />);
    expect(await screen.findByText("No skills yet")).toBeInTheDocument();
  });
});
