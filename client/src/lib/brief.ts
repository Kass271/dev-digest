/* brief.ts — PR Why + Risk Brief constants + pure helpers. */
import type { RiskSeverity } from "@devdigest/shared";
import type { IconName } from "@devdigest/ui";
import { ApiError } from "./api";

/**
 * Client-local mirrors of `BRIEF_LIMITS` in `@devdigest/shared` (only TYPES may
 * be imported from there, see `lib/skills.ts`). Keep in sync; `brief.test.ts`
 * asserts they equal the shared values.
 */
export const BRIEF_POLL_MS = 2000;
export const BRIEF_NAV_MESSAGE_MS = 2600;
export const BRIEF_RISKS_MAX = 8;
export const BRIEF_FOCUS_MAX = 8;
export const BRIEF_FILE_REFS_MAX = 3;

const RISK_KIND_ICON = {
  security: "Shield",
  db_migration: "Database",
  breaking_api: "AlertOctagon",
  perf: "Zap",
  deps: "Boxes",
} as const satisfies Record<string, IconName>;

/** Icon of a risk. `kind` is a free string written by the model. */
export function riskKindIcon(kind: string): IconName {
  return Object.hasOwn(RISK_KIND_ICON, kind)
    ? RISK_KIND_ICON[kind as keyof typeof RISK_KIND_ICON]
    : "AlertTriangle";
}

export const SEVERITY_COLOR: Record<RiskSeverity, string> = {
  high: "var(--crit)",
  medium: "var(--warn)",
  low: "var(--info)",
};

/** A line number from a URL or a file ref: a positive integer, else undefined. */
export function parseLineParam(raw: string | null | undefined): number | undefined {
  if (!raw || !/^[1-9]\d*$/.test(raw)) return undefined;
  const line = Number(raw);
  return Number.isSafeInteger(line) ? line : undefined;
}

/** Split a risk file ref (`path`, `path:12`, `path:12-18`) for navigation. */
export function parseFileRef(ref: string): { file: string; line?: number } {
  const m = /:(\d+)(?:-\d+)?$/.exec(ref);
  if (!m) return { file: ref };
  return { file: ref.slice(0, m.index), line: parseLineParam(m[1]) };
}

/** Files changed deep link (IF-5). Built by hand so a space is `%20`, not `+`. */
export function briefDeepLink(repoId: string, number: number | string, file: string, line?: number): string {
  const base = `/repos/${encodeURIComponent(repoId)}/pulls/${number}?tab=diff&file=${encodeURIComponent(file)}`;
  return line ? `${base}&line=${line}` : base;
}

export type BriefErrorKey =
  | "errors.notFound"
  | "errors.noFiles"
  | "errors.rateLimited"
  | "errors.missingKey"
  | "errors.generationFailed"
  | "errors.loadFailed";

/**
 * `brief` message key for a failed read (`"load"`) or generation (`"generate"`).
 * Null means "show no banner": a generation is already running and the section
 * follows it instead.
 */
export function briefErrorKey(err: unknown, source: "load" | "generate" = "load"): BriefErrorKey | null {
  const fallback = source === "load" ? "errors.loadFailed" : "errors.generationFailed";
  if (!(err instanceof ApiError)) return fallback;
  if (err.status === 404) return "errors.notFound";
  if (err.status === 409 && err.code === "brief_in_progress") return null;
  if (err.status === 409 && err.code === "brief_no_files") return "errors.noFiles";
  if (err.status === 429) return "errors.rateLimited";
  if (err.status === 500 && err.code === "config_error") return "errors.missingKey";
  return fallback;
}
