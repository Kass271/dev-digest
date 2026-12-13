import type { CSSProperties } from "react";

/** Co-located styles for the shared Context tab. */
export const s = {
  wrap: { maxWidth: 680, display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  controls: { display: "flex", gap: 10, alignItems: "stretch" } satisfies CSSProperties,
  picker: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  filter: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  hint: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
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
  footer: {
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    display: "flex",
    flexDirection: "column",
    gap: 6,
    fontSize: 12.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  warn: { color: "var(--crit)", fontSize: 12.5 } satisfies CSSProperties,
  actions: { display: "flex", gap: 8 } satisfies CSSProperties,
} as const;
