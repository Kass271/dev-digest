/** Confidence level → badge colours (token pairs from the UI kit). */
export const LEVEL_COLORS = {
  high: { color: "var(--ok)", bg: "var(--ok-bg)" },
  medium: { color: "var(--warn)", bg: "var(--warn-bg)" },
  low: { color: "var(--crit)", bg: "var(--crit-bg)" },
  none: { color: "var(--text-muted)", bg: "var(--bg-hover)" },
} as const;

/** Lists longer than this are cut in the UI (the server already bounds them). */
export const MAX_LIST_ITEMS = 8;
