import type { CSSProperties } from "react";

export const s = {
  grid: {
    listStyle: "none",
    margin: "4px 0 0",
    padding: 0,
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 10,
  } satisfies CSSProperties,
  card: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 7,
    padding: 12,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  title: { fontSize: 13, fontWeight: 600, lineHeight: 1.35 } satisfies CSSProperties,
  scope: { fontSize: 11, color: "var(--text-muted)" } satisfies CSSProperties,
  badge: { border: "1px solid var(--border-strong)" } satisfies CSSProperties,
};
