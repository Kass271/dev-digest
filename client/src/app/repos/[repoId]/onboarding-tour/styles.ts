import type { CSSProperties } from "react";

/** Styles shared by the tour section bodies (design: onboarding-tour-n5.jsx). */
export const s = {
  list: {
    listStyle: "none",
    margin: "4px 0 0",
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  } satisfies CSSProperties,
  hint: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  link: { color: "var(--accent-text)", fontSize: 12.5, overflowWrap: "anywhere" } satisfies CSSProperties,
};
