import type { SmartDiffRole } from "@devdigest/shared";

/** Role display order — mirrors the contract's `SmartDiffRole.options` (checked in constants.test.ts). */
export const SMART_DIFF_ROLES = ["core", "wiring", "tests", "config", "boilerplate"] as const satisfies readonly SmartDiffRole[];

/** Role → CSS colour token for the group header square. */
export const ROLE_COLOR: Record<SmartDiffRole, string> = {
  core: "var(--accent)",
  wiring: "var(--warn)",
  tests: "var(--ok)",
  config: "var(--sugg)",
  boilerplate: "var(--text-muted)",
};

export const DIFF_ORDER = { smart: "smart", original: "original" } as const;
export type DiffOrder = (typeof DIFF_ORDER)[keyof typeof DIFF_ORDER];

/** Paths shown per proposed split in the split banner; the rest collapse into "+N more". */
export const SPLIT_PREVIEW_FILES = 3;
