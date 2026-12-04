import type { CSSProperties } from "react";

export const s = {
  wrap: { maxWidth: 720, display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  stat: {
    maxWidth: 240,
    padding: 15,
    borderRadius: 9,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  statLabel: { fontSize: 11, fontWeight: 600, color: "var(--text-muted)", letterSpacing: "0.03em" } satisfies CSSProperties,
  statValueRow: { marginTop: 10 } satisfies CSSProperties,
  statValue: { fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  statSuffix: { fontSize: 15, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 9,
    padding: "8px 10px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  agentIcon: {
    width: 22,
    height: 22,
    borderRadius: 6,
    background: "var(--accent-bg)",
    color: "var(--accent)",
    display: "grid",
    placeItems: "center",
  } satisfies CSSProperties,
  agentName: { fontSize: 12.5, fontWeight: 600, flex: 1 } satisfies CSSProperties,
  open: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
