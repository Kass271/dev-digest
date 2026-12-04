import type { CSSProperties } from "react";
import type { DiffLine } from "./helpers";

const LINE_BG: Record<DiffLine["kind"], string> = {
  same: "transparent",
  add: "var(--ok-bg)",
  del: "var(--crit-bg)",
};
const LINE_FG: Record<DiffLine["kind"], string> = {
  same: "var(--text-secondary)",
  add: "var(--ok)",
  del: "var(--crit)",
};

export const s = {
  body: { padding: "12px 0", fontSize: 12.5, lineHeight: "20px", overflowX: "auto" } satisfies CSSProperties,
  line: (kind: DiffLine["kind"]): CSSProperties => ({
    display: "flex",
    background: LINE_BG[kind],
    color: LINE_FG[kind],
    padding: "0 16px",
  }),
  sign: { width: 18, flexShrink: 0, userSelect: "none" } satisfies CSSProperties,
  text: { whiteSpace: "pre-wrap" } satisfies CSSProperties,
  identical: { padding: 24, fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  close: { marginLeft: "auto" } satisfies CSSProperties,
} as const;
