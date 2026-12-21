/* Pure domain math for the eval display components: formatting, deltas,
   line diff, case flips and config diffs. No React, no i18n (callers pass copy). */
import type { EvalCaseResult, EvalConfigSnapshot, EvalRunDetail } from "@devdigest/shared";

export const DASH = "—";
/** Max lines per side for `lineDiff`; larger prompts are not diffed. */
export const DIFF_MAX_LINES = 2000;

/** 0.82 → "82%"; null/NaN → null (callers render the dash with a reason). */
export function formatPercent(v: number | null | undefined): string | null {
  if (v == null || Number.isNaN(v)) return null;
  return `${Math.round(v * 100)}%`;
}

/** Whole-point delta of two fractions, rounded. null when either side is unknown. */
export function pointsBetween(from: number | null | undefined, to: number | null | undefined): number | null {
  if (from == null || to == null) return null;
  return Math.round((to - from) * 100);
}

/** 4 → "▲4pt", -2 → "▼2pt", 0 → "0pt", null → null. Input is whole points. */
export function formatPoints(points: number | null | undefined): string | null {
  if (points == null || Number.isNaN(points)) return null;
  if (points === 0) return "0pt";
  return `${points > 0 ? "▲" : "▼"}${Math.abs(points)}pt`;
}

/** Delta of a fraction (0.04) → "▲4pt". */
export function formatFractionDelta(delta: number | null | undefined): string | null {
  return delta == null ? null : formatPoints(Math.round(delta * 100));
}

/** Plain 2 dp amount for compare cards: 0.2 → "0.20". */
export function formatAmount(usd: number | null | undefined): string | null {
  return usd == null ? null : usd.toFixed(2);
}

/** "$0.23" (2 dp) for the trend tooltip; null → null. */
export function formatUsd2(usd: number | null | undefined): string | null {
  return usd == null ? null : `$${usd.toFixed(2)}`;
}

/** Cost delta "▲0.02" / "▼0.01" / "0.00"; null when either side is unknown. */
export function formatAmountDelta(from: number | null | undefined, to: number | null | undefined): string | null {
  if (from == null || to == null) return null;
  const d = Math.round((to - from) * 100) / 100;
  if (d === 0) return "0.00";
  return `${d > 0 ? "▲" : "▼"}${Math.abs(d).toFixed(2)}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-05-29 09:14". Local time unless `timeZone` is "UTC" (used by tests). */
export function formatDateTime(iso: string, timeZone?: "UTC"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const utc = timeZone === "UTC";
  const y = utc ? d.getUTCFullYear() : d.getFullYear();
  const mo = (utc ? d.getUTCMonth() : d.getMonth()) + 1;
  const da = utc ? d.getUTCDate() : d.getDate();
  const h = utc ? d.getUTCHours() : d.getHours();
  const mi = utc ? d.getUTCMinutes() : d.getMinutes();
  return `${y}-${pad(mo)}-${pad(da)} ${pad(h)}:${pad(mi)}`;
}

/** Dataset versions are long hashes: show the first 8 chars and an ellipsis. */
export function shortDataset(version: string): string {
  return `${version.slice(0, 8)}…`;
}

// ---- Line diff --------------------------------------------------------------

export type DiffLineType = "same" | "added" | "removed";
export interface DiffLine {
  type: DiffLineType;
  text: string;
}
export type LineDiff =
  | { kind: "diff"; lines: DiffLine[]; changed: boolean }
  | { kind: "too_large" };

/** LCS line diff. Trims the common head/tail first; refuses more than 2,000 lines per side. */
export function lineDiff(a: string, b: string): LineDiff {
  const A = a === "" ? [] : a.split("\n");
  const B = b === "" ? [] : b.split("\n");
  if (A.length > DIFF_MAX_LINES || B.length > DIFF_MAX_LINES) return { kind: "too_large" };

  let head = 0;
  while (head < A.length && head < B.length && A[head] === B[head]) head++;
  let tail = 0;
  while (tail < A.length - head && tail < B.length - head && A[A.length - 1 - tail] === B[B.length - 1 - tail]) tail++;

  const midA = A.slice(head, A.length - tail);
  const midB = B.slice(head, B.length - tail);
  const n = midA.length;
  const m = midB.length;
  const w = m + 1;
  const dp = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] =
        midA[i] === midB[j] ? dp[(i + 1) * w + j + 1]! + 1 : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!);
    }
  }

  const lines: DiffLine[] = [];
  for (let k = 0; k < head; k++) lines.push({ type: "same", text: A[k]! });
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (midA[i] === midB[j]) {
      lines.push({ type: "same", text: midA[i]! });
      i++;
      j++;
    } else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) {
      lines.push({ type: "removed", text: midA[i++]! });
    } else {
      lines.push({ type: "added", text: midB[j++]! });
    }
  }
  while (i < n) lines.push({ type: "removed", text: midA[i++]! });
  while (j < m) lines.push({ type: "added", text: midB[j++]! });
  for (let k = A.length - tail; k < A.length; k++) lines.push({ type: "same", text: A[k]! });

  return { kind: "diff", lines, changed: lines.some((l) => l.type !== "same") };
}

// ---- Run comparison ---------------------------------------------------------

/** Older run first, by start time (ties keep the given order). */
export function orderRuns<T extends { started_at: string }>(x: T, y: T): [T, T] {
  return Date.parse(y.started_at) < Date.parse(x.started_at) ? [y, x] : [x, y];
}

export interface CaseFlip {
  case_id: string;
  case_name: string;
  case_deleted: boolean;
  /** null = the case is not part of that run. */
  from: EvalCaseResult["status"] | null;
  to: EvalCaseResult["status"] | null;
}

/** Cases whose status differs between two runs (including cases present in only one). */
export function caseFlips(runA: Pick<EvalRunDetail, "results">, runB: Pick<EvalRunDetail, "results">): CaseFlip[] {
  const a = new Map(runA.results.map((r) => [r.case_id, r]));
  const b = new Map(runB.results.map((r) => [r.case_id, r]));
  const flips: CaseFlip[] = [];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const ra = a.get(id);
    const rb = b.get(id);
    if (ra?.status === rb?.status) continue;
    const ref = rb ?? ra!;
    flips.push({
      case_id: id,
      case_name: ref.case_name,
      case_deleted: ref.case_deleted,
      from: ra?.status ?? null,
      to: rb?.status ?? null,
    });
  }
  return flips.sort((x, y) => x.case_name.localeCompare(y.case_name));
}

export type ConfigField = "provider" | "model" | "strategy" | "skills";
export interface ConfigDiff {
  field: ConfigField;
  /** One entry per change; skills list one entry per skill: "name v1 → v2". */
  changes: string[];
}

/** Provider, model, strategy and skill-version differences (the prompt is diffed separately). */
export function configDiffs(a: EvalConfigSnapshot, b: EvalConfigSnapshot): ConfigDiff[] {
  const out: ConfigDiff[] = [];
  for (const field of ["provider", "model", "strategy"] as const) {
    if (a[field] !== b[field]) out.push({ field, changes: [`${a[field]} → ${b[field]}`] });
  }
  const sa = new Map(a.skills.map((s) => [s.name, s.version]));
  const sb = new Map(b.skills.map((s) => [s.name, s.version]));
  const skillChanges: string[] = [];
  for (const name of [...new Set([...sa.keys(), ...sb.keys()])].sort()) {
    const va = sa.get(name);
    const vb = sb.get(name);
    if (va === vb) continue;
    skillChanges.push(`${name} ${va == null ? DASH : `v${va}`} → ${vb == null ? DASH : `v${vb}`}`);
  }
  if (skillChanges.length) out.push({ field: "skills", changes: skillChanges });
  return out;
}
