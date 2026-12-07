import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "inline-flex", border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" } satisfies CSSProperties,
  btn: (active: boolean): CSSProperties => ({
    padding: "4px 10px",
    fontSize: 12,
    cursor: "pointer",
    border: "none",
    background: active ? "var(--accent-bg)" : "transparent",
    color: active ? "var(--accent-text)" : "var(--text-muted)",
    fontWeight: active ? 600 : 400,
  }),
};
