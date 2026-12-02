import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { SkillsLayout } from "./SkillsLayout";

afterEach(cleanup);

describe("SkillsLayout", () => {
  it("renders the list and the content side by side", () => {
    render(<SkillsLayout list={<div>LIST</div>}>CONTENT</SkillsLayout>);
    expect(screen.getByRole("complementary")).toHaveTextContent("LIST");
    expect(screen.getByRole("main")).toHaveTextContent("CONTENT");
  });
});
