import type { CSSProperties } from "react";

export const s = {
  grid: { display: "grid", gridTemplateColumns: "1fr 1fr", minHeight: 440 } satisfies CSSProperties,
  left: { padding: 24, borderRight: "1px solid var(--border)", minWidth: 0 } satisfies CSSProperties,
  right: { padding: 24, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 } satisfies CSSProperties,
  expectedHead: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  badge: (ok: boolean): CSSProperties => ({
    fontSize: 12,
    fontWeight: 600,
    padding: "3px 8px",
    borderRadius: 6,
    color: ok ? "var(--ok, #2ea043)" : "var(--crit)",
    background: "var(--bg-surface)",
  }),
  pre: {
    margin: 0,
    padding: 12,
    fontSize: 12.5,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    background: "var(--bg-surface)",
    borderRadius: 7,
    maxHeight: 280,
    overflow: "auto",
  } satisfies CSSProperties,
  fileRow: { display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13 } satisfies CSSProperties,
  panel: { padding: "10px 12px", borderRadius: 7, border: "1px solid var(--border)", fontSize: 13 } satisfies CSSProperties,
  notice: { padding: "10px 12px", borderRadius: 7, background: "var(--bg-surface)", fontSize: 13 } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13 } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  tabBody: { paddingTop: 14 } satisfies CSSProperties,
};
