import type { CSSProperties } from "react";

export const s = {
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "6px 12px",
    borderRadius: 7,
    background: "var(--code-bg)",
    border: "1px solid var(--border)",
  } satisfies CSSProperties,
  number: { fontSize: 11, color: "var(--text-muted)", width: 14 } satisfies CSSProperties,
  code: {
    fontSize: 12,
    color: "var(--text-primary)",
    flex: 1,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
};
