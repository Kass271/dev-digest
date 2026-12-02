import type { CSSProperties } from "react";

export const s = {
  body: { padding: "18px 24px" } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 8 } satisfies CSSProperties,
  unused: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  label: { fontSize: 13, color: "var(--text-secondary)", marginBottom: 10 } satisfies CSSProperties,
  list: { listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  item: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 13,
    fontWeight: 600,
    padding: "7px 10px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  icon: { color: "var(--accent)" } satisfies CSSProperties,
} as const;
