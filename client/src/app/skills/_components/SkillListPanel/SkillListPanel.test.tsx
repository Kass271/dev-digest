import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Skill } from "@devdigest/shared";
import { renderWithProviders, mockFetch, reply } from "../../../../test/render";
import { SkillListPanel } from "./SkillListPanel";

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

const LIST = [sk("s1", "alpha-rule"), sk("s2", "beta-rule"), sk("s3", "gamma-sql")];

describe("SkillListPanel", () => {
  it("renders cards in server (name) order and filters on search", async () => {
    mockFetch({ "GET /skills": LIST });
    renderWithProviders(<SkillListPanel onSelect={() => {}} />);
    await screen.findByText("alpha-rule");
    const names = screen.getAllByText(/-rule$|-sql$/).map((n) => n.textContent);
    expect(names).toEqual(["alpha-rule", "beta-rule", "gamma-sql"]);
    fireEvent.change(screen.getByLabelText("Search skills…"), { target: { value: "sql" } });
    expect(screen.queryByText("alpha-rule")).not.toBeInTheDocument();
    expect(screen.getByText("gamma-sql")).toBeInTheDocument();
  });

  it("toggles optimistically and rolls back on error, without reordering", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { calls } = mockFetch({
      "GET /skills": LIST,
      "PUT /skills/s2": async () => {
        await gate;
        return reply(500, { error: { code: "x", message: "boom" } });
      },
    });
    renderWithProviders(<SkillListPanel onSelect={() => {}} />);
    await screen.findByText("beta-rule");
    const sw = () => screen.getAllByRole("switch")[1]!;
    fireEvent.click(sw());
    await waitFor(() => expect(sw()).toHaveAttribute("aria-checked", "false")); // optimistic
    expect(screen.getAllByText(/-rule$|-sql$/).map((n) => n.textContent)).toEqual(["alpha-rule", "beta-rule", "gamma-sql"]);
    release();
    await waitFor(() => expect(sw()).toHaveAttribute("aria-checked", "true")); // rolled back
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toEqual({ enabled: false });
  });

  it("calls onSelect when a card is clicked", async () => {
    mockFetch({ "GET /skills": LIST });
    const onSelect = vi.fn();
    renderWithProviders(<SkillListPanel onSelect={onSelect} />);
    fireEvent.click(await screen.findByText("beta-rule"));
    expect(onSelect).toHaveBeenCalledWith("s2");
  });

  it("shows the empty state when there are no skills", async () => {
    mockFetch({ "GET /skills": [] });
    renderWithProviders(<SkillListPanel onSelect={() => {}} />);
    expect(await screen.findByText("No skills yet")).toBeInTheDocument();
  });
});
