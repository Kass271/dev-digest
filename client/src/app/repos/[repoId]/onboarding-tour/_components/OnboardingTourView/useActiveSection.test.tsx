import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useActiveSection } from "./useActiveSection";

const IDS = ["one", "two", "three"] as const;

let callback: IntersectionObserverCallback;
const observed: string[] = [];
const disconnect = vi.fn();

class ObserverStub {
  constructor(cb: IntersectionObserverCallback) {
    callback = cb;
  }
  observe(el: Element) {
    observed.push(el.id);
  }
  disconnect = disconnect;
}

const intersect = (...changes: [id: string, isIntersecting: boolean][]) =>
  act(() =>
    callback(
      changes.map(([id, isIntersecting]) => ({ target: document.getElementById(id)!, isIntersecting }) as unknown as IntersectionObserverEntry),
      {} as IntersectionObserver,
    ),
  );

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", ObserverStub);
  document.body.innerHTML = IDS.map((id) => `<section id="${id}"></section>`).join("");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  observed.length = 0;
  disconnect.mockClear();
  document.body.innerHTML = "";
});

describe("useActiveSection", () => {
  it("defaults to the first id and observes nothing until ready", () => {
    const { result } = renderHook(() => useActiveSection(IDS, false));
    expect(result.current).toBe("one");
    expect(observed).toEqual([]);
  });

  it("picks the topmost visible section and keeps the last one when none is visible", () => {
    const { result } = renderHook(() => useActiveSection(IDS, true));
    expect(observed).toEqual(["one", "two", "three"]);
    intersect(["three", true], ["two", true]);
    expect(result.current).toBe("two");
    intersect(["two", false]);
    expect(result.current).toBe("three");
    intersect(["three", false]);
    expect(result.current).toBe("three");
  });

  it("disconnects on unmount", () => {
    const { unmount } = renderHook(() => useActiveSection(IDS, true));
    expect(disconnect).not.toHaveBeenCalled();
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
