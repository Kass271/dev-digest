import type { CSSProperties } from "react";

export const s = {
  wrap: { maxWidth: 720 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, marginBottom: 4 } satisfies CSSProperties,
  hint: { fontSize: 12.5, color: "var(--text-muted)", marginBottom: 14 } satisfies CSSProperties,
  md: { fontSize: 13, lineHeight: 1.6, color: "var(--text-secondary)" } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  link: { color: "var(--accent-text)", textDecoration: "underline" } satisfies CSSProperties,
  pre: {
    margin: "10px 0",
    padding: "12px 14px",
    fontSize: 12,
    lineHeight: 1.6,
    background: "var(--bg-surface)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    overflowX: "auto",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  code: { fontSize: "0.92em" } satisfies CSSProperties,
  imgAlt: { fontStyle: "italic", color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
