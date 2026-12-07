/* annotations — generic "something attached to lines of a file" slot for the
   DiffViewer. The viewer knows nothing about what an annotation is (findings,
   notes, …): callers supply the colour, label and a render function. */
import type React from "react";

export interface DiffAnnotation {
  id: string;
  path: string;
  /** New-side line range (inclusive). */
  startLine: number;
  endLine: number;
  /** CSS colour for the 3px left bar; null = no bar. */
  color: string | null;
  /** Bar tooltip / accessible label. */
  label: string;
  render: () => React.ReactNode;
}

export interface AnchoredAnnotations {
  byLine: Map<number, DiffAnnotation[]>;
  unanchored: DiffAnnotation[];
}

/** Annotations of one file, in caller (priority) order. */
export function annotationsForFile(list: DiffAnnotation[] | undefined, path: string): DiffAnnotation[] {
  return list ? list.filter((a) => a.path === path) : [];
}

/** Anchor at `endLine` if rendered, else `startLine` if rendered, else unanchored. */
export function anchorAnnotations(fileAnns: DiffAnnotation[], renderedNewLines: Set<number>): AnchoredAnnotations {
  const byLine = new Map<number, DiffAnnotation[]>();
  const unanchored: DiffAnnotation[] = [];
  for (const a of fileAnns) {
    const at = renderedNewLines.has(a.endLine) ? a.endLine : renderedNewLines.has(a.startLine) ? a.startLine : null;
    if (at === null) {
      unanchored.push(a);
      continue;
    }
    const list = byLine.get(at);
    if (list) list.push(a);
    else byLine.set(at, [a]);
  }
  return { byLine, unanchored };
}

/** Bar for a new-side line: the first (highest-priority) annotation with a colour covering it. */
export function barFor(fileAnns: DiffAnnotation[], newNo: number | undefined): { color: string; label: string } | null {
  if (newNo === undefined) return null;
  for (const a of fileAnns) {
    if (a.color && newNo >= a.startLine && newNo <= a.endLine) return { color: a.color, label: a.label };
  }
  return null;
}
