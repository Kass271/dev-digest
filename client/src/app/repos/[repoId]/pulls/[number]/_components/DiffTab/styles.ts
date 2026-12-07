import type { CSSProperties } from "react";

export const s = {
  toolbar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, margin: "4px 0 12px" } satisfies CSSProperties,
  summary: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  groups: { display: "flex", flexDirection: "column", gap: 18 } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
} as const;
