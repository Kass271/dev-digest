import type { CSSProperties } from "react";

/** Editor height from the design (CodeEditor). */
const EDITOR_HEIGHT = 460;
/** Shared line height so gutter numbers align with textarea lines. */
export const LINE_HEIGHT = 21;

export const s = {
  frame: {
    border: "1px solid var(--border-strong)",
    borderRadius: 8,
    overflow: "hidden",
    background: "var(--bg-surface)",
    display: "flex",
    flexDirection: "column",
    height: EDITOR_HEIGHT,
  } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "9px 14px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  fileIcon: { color: "var(--text-muted)" } satisfies CSSProperties,
  filename: { fontSize: 12.5, fontWeight: 600 } satisfies CSSProperties,
  counter: (over: boolean): CSSProperties => ({
    marginLeft: "auto",
    fontSize: 11,
    color: over ? "var(--crit)" : "var(--text-muted)",
    fontWeight: over ? 700 : 400,
  }),
  tokens: { fontSize: 11, color: "var(--text-muted)" } satisfies CSSProperties,
  scroll: { flex: 1, overflow: "auto", padding: "10px 0" } satisfies CSSProperties,
  grid: { display: "flex", alignItems: "flex-start", minWidth: "100%" } satisfies CSSProperties,
  gutter: {
    width: 40,
    flexShrink: 0,
    textAlign: "right",
    paddingRight: 14,
    color: "var(--text-muted)",
    userSelect: "none",
    fontSize: 12.5,
    lineHeight: `${LINE_HEIGHT}px`,
  } satisfies CSSProperties,
  textarea: {
    flex: 1,
    minWidth: 0,
    resize: "none",
    overflow: "hidden",
    whiteSpace: "pre",
    border: "none",
    outline: "none",
    padding: 0,
    background: "transparent",
    color: "var(--text-primary)",
    fontSize: 12.5,
    lineHeight: `${LINE_HEIGHT}px`,
  } satisfies CSSProperties,
} as const;
