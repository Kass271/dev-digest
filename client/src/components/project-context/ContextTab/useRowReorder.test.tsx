import type React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useRowReorder } from "./useRowReorder";

afterEach(cleanup);

const dragEvent = () => ({ preventDefault: vi.fn() }) as unknown as React.DragEvent;

function setup(disabled = false) {
  const move = vi.fn();
  const moveOnto = vi.fn();
  const { result } = renderHook(() => useRowReorder({ selected: ["a", "b"], disabled, move, moveOnto }));
  return { result, move, moveOnto, row: (path: string) => result.current(path)! };
}

describe("useRowReorder", () => {
  it("has no reorder props for a document that is not attached", () => {
    expect(setup().result.current("c")).toBeUndefined();
  });

  it("moves a row and asks it to take the focus back once", () => {
    const { row, move } = setup();
    act(() => row("b").onMove(-1));
    expect(move).toHaveBeenCalledWith("b", -1);
    expect(row("b").refocus).toBe(-1);
    expect(row("a").refocus).toBeNull();
    act(() => row("b").onRefocused());
    expect(row("b").refocus).toBeNull();
  });

  it.each([
    [false, 1],
    [true, 0],
  ])("drops a dragged row onto another (disabled: %s)", (disabled, calls) => {
    const { row, moveOnto } = setup(disabled);
    act(() => row("b").onDragStart(dragEvent()));
    expect(row("b").dragging).toBe(true);
    act(() => row("a").onDrop(dragEvent()));
    expect(moveOnto).toHaveBeenCalledTimes(calls);
    expect(row("b").dragging).toBe(false);
  });
});
