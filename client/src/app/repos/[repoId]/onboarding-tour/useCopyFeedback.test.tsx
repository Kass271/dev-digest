import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useCopyFeedback } from "./useCopyFeedback";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(writeText: () => Promise<void>) {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  return renderHook(() => useCopyFeedback()).result;
}

describe("useCopyFeedback", () => {
  it("remembers the copied key for 2 s", async () => {
    const result = setup(async () => {});
    await act(() => result.current.copy("k", "text"));
    expect(result.current.copiedKey).toBe("k");
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.copiedKey).toBeNull();
  });

  it("claims nothing when the write fails", async () => {
    const result = setup(async () => {
      throw new Error("denied");
    });
    await act(() => result.current.copy("k", "text"));
    expect(result.current.copiedKey).toBeNull();
  });
});
