import type { CSSProperties } from "react";

export const s = {
  wrap: { border: "1px solid var(--warn)", borderRadius: 7, padding: "10px 12px", margin: "0 0 12px", fontSize: 13 } satisfies CSSProperties,
  title: { fontWeight: 600 } satisfies CSSProperties,
  body: { color: "var(--text-muted)", marginTop: 2 } satisfies CSSProperties,
  list: { margin: "6px 0 0", paddingLeft: 18, fontSize: 12 } satisfies CSSProperties,
} as const;
