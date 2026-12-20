/* useRowReorder — drag-and-drop and Move buttons of the attached documents,
   including which Move button gets the focus back after a row has moved. */
"use client";

import React from "react";
import { DRAG_MIME } from "./constants";
import type { RowReorder } from "./_components/DocumentRow";

export function useRowReorder({
  selected,
  disabled,
  move,
  moveOnto,
}: {
  /** Attached paths, in order. */
  selected: readonly string[];
  disabled: boolean;
  move: (path: string, delta: -1 | 1) => void;
  moveOnto: (path: string, target: string) => void;
}) {
  const [dragPath, setDragPath] = React.useState<string | null>(null);
  /** The Move button just pressed, until its row has taken the focus back. */
  const [pressed, setPressed] = React.useState<{ path: string; delta: -1 | 1 } | null>(null);

  /** Reorder props of one row; undefined when the document is not attached. */
  return (path: string): RowReorder | undefined => {
    const index = selected.indexOf(path);
    if (index < 0) return undefined;
    return {
      index,
      count: selected.length,
      disabled,
      dragging: dragPath === path,
      refocus: pressed?.path === path ? pressed.delta : null,
      onRefocused: () => setPressed(null),
      onMove: (delta) => {
        setPressed({ path, delta });
        move(path, delta);
      },
      onDragStart: (e) => {
        setDragPath(path);
        e.dataTransfer?.setData(DRAG_MIME, path);
      },
      onDragOver: (e) => {
        if (dragPath && !disabled) e.preventDefault();
      },
      onDrop: (e) => {
        e.preventDefault();
        // `dragPath` is only set by our own rows, so foreign drops are ignored.
        if (dragPath && !disabled) moveOnto(dragPath, path);
        setDragPath(null);
      },
      onDragEnd: () => setDragPath(null),
    };
  };
}
