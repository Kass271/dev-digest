import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", alignItems: "center", gap: 8, margin: "0 0 8px" } satisfies CSSProperties,
  square: (color: string): CSSProperties => ({ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }),
  label: { fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  desc: { fontSize: 12, color: "var(--text-muted)", flex: 1 } satisfies CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
