import { EVAL_LIMITS_MIRROR } from "../../lib/evals";

export const { nameMax, diffMaxChars, expectationsMax, prTitleMax, prDescriptionMax, casesPerAgentMax } =
  EVAL_LIMITS_MIRROR;

export type InputTab = "diff" | "files" | "meta";
export const INPUT_TABS: readonly InputTab[] = ["diff", "files", "meta"];

/** Appended by "+ Finding skeleton" and used to seed a brand-new case. */
export const FINDING_SKELETON = {
  kind: "must_find",
  file: "",
  start_line: 1,
  severity: "WARNING",
  category: "bug",
  title: "",
} as const;

export const EXPECTATION_KINDS: readonly string[] = ["must_find", "must_not_flag"];

/** `@@ -a,b +c,d @@` — only the new-side start and length are used. */
export const NEW_SIDE_HUNK_RE = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
export const OLD_SIDE_HUNK_RE = /^@@ -\d+(?:,(\d+))? \+/;
