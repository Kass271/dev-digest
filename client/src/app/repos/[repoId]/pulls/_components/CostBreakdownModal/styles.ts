import type { CSSProperties } from "react";

const cell: CSSProperties = { padding: "8px 12px", fontSize: 12.5, whiteSpace: "nowrap" };

/** Co-located styles for CostBreakdownModal. */
export const s = {
  cell,
  head: {
    ...cell,
    fontSize: 10.5,
    fontWeight: 600,
    color: "var(--text-muted)",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    textAlign: "left",
  } satisfies CSSProperties,
  headRight: { textAlign: "right" } satisfies CSSProperties,
  footer: { display: "flex", gap: 18, fontSize: 12.5, alignItems: "center", flexWrap: "wrap" } satisfies CSSProperties,
  muted: { color: "var(--text-muted)" } satisfies CSSProperties,
  loading: { padding: 20, display: "grid", gap: 8 } satisfies CSSProperties,
  error: { padding: 20, color: "var(--crit)", fontSize: 13 } satisfies CSSProperties,
  empty: { padding: 20, color: "var(--text-muted)", fontSize: 13 } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse" } satisfies CSSProperties,
  row: { borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  secondaryCell: { ...cell, color: "var(--text-secondary)" } satisfies CSSProperties,
  mutedCell: { ...cell, color: "var(--text-muted)" } satisfies CSSProperties,
  costCell: { ...cell, textAlign: "right" } satisfies CSSProperties,
};
