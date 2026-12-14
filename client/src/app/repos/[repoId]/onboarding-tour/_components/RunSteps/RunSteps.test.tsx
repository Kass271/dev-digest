import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, act } from "@testing-library/react";
import { renderWithIntl } from "../../intl.test-utils";
import { RunSteps } from "./RunSteps";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("RunSteps", () => {
  it("copies the exact step and confirms for 2 s (AC-24)", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderWithIntl(<RunSteps steps={["pnpm install", "pnpm dev"]} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy step 2" }));
    });
    expect(writeText.mock.calls).toEqual([["pnpm dev"]]);
    expect(screen.getByText("Copied")).toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.queryByText("Copied")).not.toBeInTheDocument();
  });

  it("does not claim a copy that failed", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    renderWithIntl(<RunSteps steps={["pnpm install"]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy step 1" }));
    });
    expect(screen.queryByText("Copied")).not.toBeInTheDocument();
  });

  it("says so when there are no commands (AC-28)", () => {
    renderWithIntl(<RunSteps steps={[]} />);
    expect(screen.getByText("No run commands were found in the README or manifests.")).toBeInTheDocument();
  });
});
