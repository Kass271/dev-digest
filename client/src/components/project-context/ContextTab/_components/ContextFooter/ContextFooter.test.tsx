import type React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import { ContextFooter } from "./ContextFooter";

afterEach(cleanup);

const base: React.ComponentProps<typeof ContextFooter> = {
  mode: "agent",
  shown: { chars: 6000, tokens: 1500, unreadable: false },
  unreadable: false,
  over: false,
  agentOver: null,
  dirty: true,
  saving: false,
  canSave: true,
  saveError: null,
  onSave: () => {},
  onCancel: () => {},
};

const button = (name: string) => screen.getByRole("button", { name });

describe("ContextFooter", () => {
  it("shows the total and calls Save and Cancel", () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    renderWithProviders(<ContextFooter {...base} onSave={onSave} onCancel={onCancel} />);
    expect(screen.getByTestId("context-budget")).toHaveTextContent("~1,500 per model call");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(button("Save"));
    fireEvent.click(button("Cancel"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("warns over the limit and disables the actions without a change", () => {
    renderWithProviders(
      <ContextFooter {...base} shown={{ chars: 70_000, tokens: 17_500, unreadable: false }} over dirty={false} canSave={false} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("over the 60,000-character limit");
    expect(button("Save")).toBeDisabled();
    expect(button("Cancel")).toBeDisabled();
  });

  it("shows a save error", () => {
    renderWithProviders(<ContextFooter {...base} saveError={new Error("boom")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save project context.");
  });
});
