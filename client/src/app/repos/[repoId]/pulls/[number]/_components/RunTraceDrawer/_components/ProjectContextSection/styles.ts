import type { CSSProperties } from "react";

/** Co-located styles for ProjectContextSection. */
export const styles = {
  wrap: { marginBottom: 8 },
  head: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8 },
  sha: { fontSize: 12, color: "var(--text-muted)" },
  toggle: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    width: "100%",
    padding: "8px 12px",
    border: "none",
    background: "transparent",
    color: "inherit",
    textAlign: "left",
    cursor: "pointer",
  },
  path: { fontSize: 12.5, wordBreak: "break-all" },
  meta: { fontSize: 12, color: "var(--text-muted)" },
  actions: { padding: "8px 12px", borderTop: "1px solid var(--border)" },
  skipped: { margin: "4px 0 0", paddingLeft: 18, fontSize: 12, color: "var(--text-secondary)" },
} satisfies Record<string, CSSProperties>;
