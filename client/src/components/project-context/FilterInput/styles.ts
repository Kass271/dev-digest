import type { CSSProperties } from "react";

/** Co-located styles for FilterInput. */
export const s = {
  box: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    height: "100%",
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  icon: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    color: "var(--text-primary)",
    background: "transparent",
    border: "none",
    outline: "none",
    padding: 0,
  } satisfies CSSProperties,
} as const;
