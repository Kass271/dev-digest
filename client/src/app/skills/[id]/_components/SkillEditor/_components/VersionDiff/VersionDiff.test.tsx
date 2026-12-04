import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../../../../test/render";
import { VersionDiff } from "./VersionDiff";

afterEach(cleanup);

describe("VersionDiff", () => {
  it("renders added and removed lines with counts", () => {
    const onClose = vi.fn();
    const { container } = renderWithProviders(
      <VersionDiff fromVersion={1} fromBody={"a\nold"} toVersion={2} toBody={"a\nnew"} onClose={onClose} />,
    );
    expect(screen.getByText("v1 → v2 (current)")).toBeInTheDocument();
    expect(container.querySelector('[data-kind="del"]')).toHaveTextContent("old");
    expect(container.querySelector('[data-kind="add"]')).toHaveTextContent("new");
    expect(screen.getByText("1 added")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close"));
    expect(onClose).toHaveBeenCalled();
  });

  it("says so when the bodies are identical", () => {
    renderWithProviders(<VersionDiff fromVersion={1} fromBody="a" toVersion={2} toBody="a" onClose={() => {}} />);
    expect(screen.getByText("No differences.")).toBeInTheDocument();
  });
});
