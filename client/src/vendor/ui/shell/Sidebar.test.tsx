import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { Sidebar } from "./Sidebar";

afterEach(cleanup);

describe("Sidebar", () => {
  it("renders the SKILLS LAB section with Skills, Agents and Conventions", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "skills" }} />);
    const section = screen.getByText("SKILLS LAB").parentElement!;
    expect(within(section).getByText("Skills").closest("a")).toHaveAttribute("href", "/skills");
    expect(within(section).getByText("Agents").closest("a")).toHaveAttribute("href", "/agents");
    expect(within(section).getByText("Conventions").closest("a")).toHaveAttribute(
      "href",
      "/repos/r1/conventions",
    );
    const workspace = screen.getByText("WORKSPACE").parentElement!;
    expect(within(workspace).getByText("Pull Requests")).toBeInTheDocument();
    expect(within(workspace).queryByText("Agents")).not.toBeInTheDocument();
  });

  it("links Project Context to the active repository in WORKSPACE (AC-6)", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "context" }} />);
    const workspace = screen.getByText("WORKSPACE").parentElement!;
    expect(within(workspace).getByText("Project Context").closest("a")).toHaveAttribute("href", "/repos/r1/context");
  });

  it("links Onboarding Tour to the active repository in WORKSPACE (AC-17)", () => {
    render(<Sidebar ctx={{ repoId: "r1", activeKey: "pulls" }} />);
    const workspace = screen.getByText("WORKSPACE").parentElement!;
    expect(within(workspace).getByRole("link", { name: "Onboarding Tour" })).toHaveAttribute(
      "href",
      "/repos/r1/onboarding-tour",
    );
  });

  it("marks no nav item active on the add-repository screen (AC-17)", () => {
    // NavItem exposes its active state only through styling (600 vs 500 weight).
    const activeLinks = () =>
      screen
        .getAllByRole("link")
        .filter((a) => (a.firstElementChild as HTMLElement).style.fontWeight === "600")
        .map((a) => a.textContent);

    const { rerender } = render(
      <Sidebar ctx={{ repoId: "r1", activeKey: "onboarding-tour" }} />,
    );
    expect(activeLinks()).toEqual(["Onboarding Tour"]);

    rerender(<Sidebar ctx={{ repoId: "r1", activeKey: "" }} />);
    expect(activeLinks()).toEqual([]);
  });
});
