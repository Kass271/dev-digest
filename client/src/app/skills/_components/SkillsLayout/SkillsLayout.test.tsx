import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { SkillsLayout } from "./SkillsLayout";

afterEach(cleanup);

describe("SkillsLayout", () => {
  it("renders the list and the content side by side", () => {
    render(<SkillsLayout list={<div>LIST</div>}>CONTENT</SkillsLayout>);
    expect(screen.getByRole("complementary")).toHaveTextContent("LIST");
    expect(screen.getByText("CONTENT").tagName).toBe("SECTION");
    // AppFrame already renders the page <main>; the layout must not nest another one.
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });
});
