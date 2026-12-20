import type { CSSProperties } from "react";

export const s = {
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 11px",
    borderRadius: 7,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  icon: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  path: { fontSize: 12.5, color: "var(--text-primary)", overflowWrap: "anywhere" } satisfies CSSProperties,
  note: { fontSize: 12, color: "var(--text-secondary)", flex: 1 } satisfies CSSProperties,
};
