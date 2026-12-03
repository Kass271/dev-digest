import type { CSSProperties } from "react";

/** Co-located styles for SeverityFilter (design: RunFindings counters). */
export const s = {
  group: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    marginBottom: 12,
  } satisfies CSSProperties,
  sep: { color: "var(--text-muted)", fontSize: 12 } satisfies CSSProperties,
  counter: (color: string, bg: string, pressed: boolean): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    padding: "3px 8px",
    borderRadius: 6,
    border: `1px solid ${pressed ? color : "transparent"}`,
    background: pressed ? bg : "transparent",
    color,
    fontSize: 11.5,
    fontWeight: 600,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    cursor: "pointer",
    textDecoration: pressed ? "none" : "underline dotted",
    textUnderlineOffset: 3,
  }),
  showAll: {
    marginLeft: 4,
    background: "none",
    border: "none",
    padding: "3px 4px",
    fontSize: 12,
    color: "var(--accent-text)",
    cursor: "pointer",
  } satisfies CSSProperties,
} as const;
