import type { CSSProperties } from "react";

/** Co-located styles for the skill ConfigTab (design: SkillConfigTab). */
export const s = {
  wrap: { maxWidth: 760 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10, marginBottom: 18 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  enabledLabel: {
    marginLeft: "auto",
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  conflict: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    marginBottom: 18,
    borderRadius: 8,
    border: "1px solid var(--warn)",
    background: "var(--warn-bg)",
    color: "var(--warn)",
    fontSize: 13,
  } satisfies CSSProperties,
  conflictText: { flex: 1, color: "var(--text-primary)" } satisfies CSSProperties,
  saveError: { fontSize: 12.5, color: "var(--crit)", marginBottom: 8 } satisfies CSSProperties,
  actions: { display: "flex", gap: 8, marginTop: 8 } satisfies CSSProperties,
  snapshotHint: {
    marginLeft: "auto",
    fontSize: 11.5,
    color: "var(--text-muted)",
    alignSelf: "center",
  } satisfies CSSProperties,
  snapshotStrong: { color: "var(--text-secondary)" } satisfies CSSProperties,
  danger: { marginTop: 24, paddingTop: 18, borderTop: "1px solid var(--border)" } satisfies CSSProperties,
  dangerRow: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  dangerText: { flex: 1 } satisfies CSSProperties,
  dangerTitle: { fontSize: 13, fontWeight: 600, color: "var(--crit)" } satisfies CSSProperties,
  dangerBody: { fontSize: 12, color: "var(--text-muted)", marginTop: 2 } satisfies CSSProperties,
} as const;
