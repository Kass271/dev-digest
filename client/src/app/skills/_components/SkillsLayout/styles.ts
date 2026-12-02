import type { CSSProperties } from "react";

/** Height of the app-shell top bar subtracted from the viewport. */
const TOPBAR_HEIGHT = 52;
/** Width of the skill card list (design: 290px). */
const LIST_WIDTH = 290;

export const s = {
  wrap: { display: "flex", height: `calc(100vh - ${TOPBAR_HEIGHT}px)` } satisfies CSSProperties,
  list: {
    width: LIST_WIDTH,
    flexShrink: 0,
    borderRight: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    background: "var(--bg-surface)",
    minHeight: 0,
  } satisfies CSSProperties,
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 } satisfies CSSProperties,
} as const;
