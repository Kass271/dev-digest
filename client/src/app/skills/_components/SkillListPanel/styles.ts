import type { CSSProperties } from "react";

/** Co-located styles for SkillListPanel (design: ScreenSkillsLab left column). */
export const s = {
  head: { padding: "14px 14px 10px" } satisfies CSSProperties,
  titleRow: { display: "flex", alignItems: "center", gap: 8, marginBottom: 12 } satisfies CSSProperties,
  h1: { fontSize: 16, fontWeight: 700, flex: 1 } satisfies CSSProperties,
  search: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "6px 10px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-primary)",
  } satisfies CSSProperties,
  searchIcon: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    background: "transparent",
    border: "none",
    outline: "none",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  list: { flex: 1, overflow: "auto", padding: "0 10px 10px" } satisfies CSSProperties,
  skeleton: { marginBottom: 8, borderRadius: 8 } satisfies CSSProperties,
  noMatch: { fontSize: 12.5, color: "var(--text-muted)", padding: "12px 4px" } satisfies CSSProperties,
} as const;
