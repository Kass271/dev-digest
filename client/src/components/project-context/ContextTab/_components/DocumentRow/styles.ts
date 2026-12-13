import type { CSSProperties } from "react";

/** Co-located styles for DocumentRow. */
export const s = {
  row: (on: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 11,
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: on ? "var(--bg-hover)" : "var(--bg-elevated)",
    minHeight: 42,
  }),
  path: { fontSize: 12.5, fontWeight: 600, flex: 1, minWidth: 0, overflowWrap: "anywhere" } satisfies CSSProperties,
  meta: { fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
} as const;
