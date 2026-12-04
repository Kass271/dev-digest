import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithProviders } from "../../test/render";
import { SkillTypePill, SkillTypeTile } from "./SkillTypePill";

afterEach(cleanup);

describe("SkillTypePill", () => {
  it("renders the translated type label tinted by type", () => {
    renderWithProviders(<SkillTypePill type="security" />);
    expect(screen.getByText("security")).toHaveStyle({ color: "#ef4444" });
  });

  it("renders a decorative type tile", () => {
    const { container } = renderWithProviders(<SkillTypeTile type="convention" />);
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
  });
});
