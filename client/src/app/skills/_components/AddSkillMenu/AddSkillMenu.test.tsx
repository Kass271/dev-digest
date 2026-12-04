import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { AddSkillMenu } from "./AddSkillMenu";

afterEach(cleanup);

describe("AddSkillMenu", () => {
  it("lists the items in design order; URL + community are disabled", () => {
    const onCreate = vi.fn();
    renderWithProviders(<AddSkillMenu onCreate={onCreate} />);
    fireEvent.click(screen.getByText("Add Skill"));
    const items = screen.getAllByRole("button").map((b) => b.textContent);
    const labels = ["Import from file", "Import from URL", "Search community skills…", "Create from scratch"];
    const idx = labels.map((l) => items.findIndex((x) => x?.includes(l)));
    expect(idx.every((i, k) => i >= 0 && (k === 0 || i > (idx[k - 1] ?? -1)))).toBe(true);

    const url = screen.getByRole("button", { name: /Import from URL/ });
    expect(url).toBeDisabled();
    expect(screen.getAllByText("coming soon")).toHaveLength(2);
  });

  it("calls onCreate with the chosen mode", () => {
    const onCreate = vi.fn();
    renderWithProviders(<AddSkillMenu onCreate={onCreate} />);
    fireEvent.click(screen.getByText("Add Skill"));
    fireEvent.click(screen.getByText("Create from scratch"));
    expect(onCreate).toHaveBeenCalledWith("scratch");
    fireEvent.click(screen.getByText("Add Skill"));
    fireEvent.click(screen.getByText("Import from file"));
    expect(onCreate).toHaveBeenCalledWith("file");
  });
});
