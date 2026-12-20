import type { CSSProperties } from "react";

/** Co-located styles for the Project Context page. */
export const s = {
  page: { display: "flex", alignItems: "stretch", minHeight: "100%" } satisfies CSSProperties,
  left: {
    width: 240,
    flexShrink: 0,
    borderRight: "1px solid var(--border)",
    padding: 12,
    display: "flex",
    flexDirection: "column",
    gap: 10,
  } satisfies CSSProperties,
  h1: {
    fontSize: 12,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  item: (on: boolean): CSSProperties => ({
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "6px 8px",
    borderRadius: 6,
    border: "none",
    textAlign: "left",
    cursor: "pointer",
    color: "var(--text-primary)",
    background: on ? "var(--bg-hover)" : "transparent",
  }),
  path: { fontSize: 12, flex: 1, minWidth: 0, overflowWrap: "anywhere" } satisfies CSSProperties,
  footer: { marginTop: "auto", paddingTop: 8, fontSize: 11.5, color: "var(--text-muted)" } satisfies CSSProperties,
  right: { flex: 1, minWidth: 0, padding: "20px 28px", display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  docPath: { fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" } satisfies CSSProperties,
  meta: { display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  state: { padding: 24, display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
} as const;
