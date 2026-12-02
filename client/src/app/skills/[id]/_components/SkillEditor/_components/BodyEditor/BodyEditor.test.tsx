import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../../../../test/render";
import { BodyEditor } from "./BodyEditor";

afterEach(cleanup);

describe("BodyEditor", () => {
  it("shows the filename, line numbers, chars and token estimate", () => {
    renderWithProviders(<BodyEditor filename="rule.md" value={"# a\nb\nc"} onChange={() => {}} dirty={false} />);
    expect(screen.getByText("rule.md")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByTestId("body-chars")).toHaveTextContent("7 / 20,000 chars");
    expect(screen.getByText("~2 tokens")).toBeInTheDocument();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
  });

  it("shows the unsaved badge and forwards edits", () => {
    const onChange = vi.fn();
    renderWithProviders(<BodyEditor filename="rule.md" value="x" onChange={onChange} dirty />);
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Skill body editor"), { target: { value: "xy" } });
    expect(onChange).toHaveBeenCalledWith("xy");
  });
});
