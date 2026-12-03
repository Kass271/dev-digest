import type { CSSProperties } from "react";

/** Co-located styles for ConventionsView (design: ScreenConventions). */
export const s = {
  page: { padding: "20px 28px 40px", maxWidth: 880, margin: "0 auto" } satisfies CSSProperties,
  header: { display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 18 } satisfies CSSProperties,
  headerText: { flex: 1 } satisfies CSSProperties,
  h1: { fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  repo: { color: "var(--accent-text)" } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-secondary)", marginTop: 3 } satisfies CSSProperties,
  count: { fontSize: 12.5, color: "var(--text-muted)", marginBottom: 14 } satisfies CSSProperties,
  scanning: { fontSize: 12.5, color: "var(--text-muted)", marginBottom: 14 } satisfies CSSProperties,
  notice: (tone: "warn" | "error"): CSSProperties => ({
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: "11px 14px",
    borderRadius: 8,
    marginBottom: 16,
    fontSize: 13,
    lineHeight: 1.45,
    color: tone === "warn" ? "var(--warn)" : "var(--crit)",
    background: tone === "warn" ? "var(--warn-bg)" : "var(--crit-bg)",
    border: "1px solid currentColor",
  }),
  noticeTitle: { fontWeight: 600 } satisfies CSSProperties,
  noticeBody: { color: "var(--text-secondary)" } satisfies CSSProperties,
  skeleton: { marginBottom: 12, borderRadius: 9 } satisfies CSSProperties,
} as const;
