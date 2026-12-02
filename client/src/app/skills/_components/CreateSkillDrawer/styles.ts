import type { CSSProperties } from "react";

/** Co-located styles for CreateSkillDrawer. */
export const s = {
  tabs: { marginBottom: 20 } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 } satisfies CSSProperties,
  error: { fontSize: 12.5, color: "var(--crit)", marginTop: 8, marginRight: "auto" } satisfies CSSProperties,
  ok: { fontSize: 12.5, color: "var(--ok)", marginTop: 8 } satisfies CSSProperties,
  fileInput: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
