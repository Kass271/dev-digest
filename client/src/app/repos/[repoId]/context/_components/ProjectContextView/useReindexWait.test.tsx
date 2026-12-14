import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useReindexWait, REINDEX_TIMEOUT_MS } from "./useReindexWait";

const h = vi.hoisted(() => ({ updatedAt: "t1", invalidate: vi.fn(), mutate: vi.fn() }));
vi.mock("@/lib/hooks/project-context", () => ({ useInvalidateProjectContext: () => h.invalidate }));
vi.mock("@/lib/hooks/repo-intel", () => ({
  useRepoIntelStatus: () => ({ data: { updatedAt: h.updatedAt } }),
  useResyncRepoIntel: () => ({ mutate: h.mutate }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  h.updatedAt = "t1";
});

function started() {
  const view = renderHook(() => useReindexWait("r1"));
  act(() => view.result.current.start());
  return view;
}

describe("useReindexWait", () => {
  it("waits until the index advances, then reloads the documents", () => {
    const { result, rerender } = started();
    expect(result.current.waiting).toBe(true);
    expect(h.invalidate).not.toHaveBeenCalled();
    h.updatedAt = "t2";
    rerender();
    expect(result.current.waiting).toBe(false);
    expect(h.invalidate).toHaveBeenCalledTimes(1);
  });

  it("gives up after the timeout", () => {
    vi.useFakeTimers();
    const { result } = started();
    act(() => vi.advanceTimersByTime(REINDEX_TIMEOUT_MS));
    expect(result.current.waiting).toBe(false);
    expect(h.invalidate).toHaveBeenCalledTimes(1);
  });

  it("stops waiting when the resync request fails", () => {
    h.mutate.mockImplementation((_: unknown, o: { onError: () => void }) => o.onError());
    expect(started().result.current.waiting).toBe(false);
  });
});
