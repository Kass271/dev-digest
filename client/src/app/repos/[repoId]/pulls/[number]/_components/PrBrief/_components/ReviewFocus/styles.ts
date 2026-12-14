import type { CSSProperties } from "react";

export const s = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 10,
    background: "var(--bg-elevated)",
    padding: "14px 16px",
  } satisfies CSSProperties,
  empty: { margin: 0, fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  link: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 9, rowGap: 2, padding: "7px 8px", borderRadius: 6 } satisfies CSSProperties,
  marker: { color: "var(--accent)", fontSize: 12, flexShrink: 0 } satisfies CSSProperties,
  location: { minWidth: 0, fontSize: 12, color: "var(--accent-text)", wordBreak: "break-all" } satisfies CSSProperties,
  reason: { flex: "1 1 280px", minWidth: 0, fontSize: 12.5, lineHeight: 1.4, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
