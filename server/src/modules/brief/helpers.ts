import {
  BRIEF_LIMITS,
  SmartDiffRole,
  type BlastResponse,
  type BriefInputKind,
} from '@devdigest/shared';
import type { BriefModelOutput } from './constants.js';

/**
 * Pure rules of the PR brief: what is read from a patch and a description, which
 * paths and lines of the model's answer survive, and how long its texts may be.
 * Every regex here is linear and runs on input cut to a stated bound.
 */

/** A hunk header is matched only within this many characters. */
const HUNK_HEADER_MAX_CHARS = 200;
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
/** Room for `./`, `a/` and `:start-end` around the longest path. */
const REF_MAX_CHARS = BRIEF_LIMITS.PATH_MAX_CHARS + 32;
const LINE_SUFFIX = /:(\d{1,9})(?:-(\d{1,9}))?$/;

export interface LineRange {
  start: number;
  end: number;
}

/** New-side line ranges of the hunk headers. No body line is ever read out. */
export function changedRanges(patch: string | null | undefined): LineRange[] {
  if (!patch) return [];
  const ranges: LineRange[] = [];
  for (const line of patch.split('\n')) {
    if (!line.startsWith('@@')) continue;
    const match = HUNK_HEADER.exec(line.slice(0, HUNK_HEADER_MAX_CHARS));
    if (!match) continue;
    const start = Number(match[1]);
    const length = match[2] === undefined ? 1 : Number(match[2]);
    if (length > 0 && start > 0) ranges.push({ start, end: start + length - 1 });
  }
  return ranges;
}

// ---------- Grounding ----------

/** The member of `set` that `raw` names, or null. */
export function normalizePath(raw: string, set: ReadonlySet<string>): string | null {
  if (raw.length > REF_MAX_CHARS) return null;
  let path = raw.trim();
  if (path.startsWith('./')) path = path.slice(2);
  else if (path.startsWith('/')) path = path.slice(1);
  if (path.length > BRIEF_LIMITS.PATH_MAX_CHARS) return null;
  if (set.has(path)) return path;
  if ((path.startsWith('a/') || path.startsWith('b/')) && set.has(path.slice(2))) {
    return path.slice(2);
  }
  return null;
}

export interface FileRef {
  path: string;
  start?: number;
  end?: number;
}

/** `path`, `path:line` or `path:start-end`; null for a line 0 or a reversed range. */
export function parseFileRef(ref: string): FileRef | null {
  if (ref.length > REF_MAX_CHARS) return null;
  const text = ref.trim();
  const match = LINE_SUFFIX.exec(text);
  if (!match) return text ? { path: text } : null;
  const path = text.slice(0, match.index);
  const start = Number(match[1]);
  const end = match[2] === undefined ? undefined : Number(match[2]);
  if (!path || start < 1 || (end !== undefined && end < start)) return null;
  return end === undefined ? { path, start } : { path, start, end };
}

function formatFileRef({ path, start, end }: FileRef): string {
  if (start === undefined) return path;
  return end === undefined ? `${path}:${start}` : `${path}:${start}-${end}`;
}

/** Ungrounded refs are removed; a risk left with none is dropped. */
export function groundRisks(
  risks: BriefModelOutput['risks'],
  set: ReadonlySet<string>,
): { risks: BriefModelOutput['risks']; droppedRisks: number; droppedFileRefs: number } {
  let droppedFileRefs = 0;
  const kept = risks.flatMap((risk) => {
    const fileRefs = risk.file_refs.flatMap((raw) => {
      const ref = parseFileRef(raw);
      const path = ref && normalizePath(ref.path, set);
      if (!ref || !path) {
        droppedFileRefs += 1;
        return [];
      }
      return [formatFileRef({ ...ref, path })];
    });
    return fileRefs.length > 0 ? [{ ...risk, file_refs: fileRefs }] : [];
  });
  return { risks: kept, droppedRisks: risks.length - kept.length, droppedFileRefs };
}

export function groundFocus(
  items: BriefModelOutput['review_focus'],
  set: ReadonlySet<string>,
): { items: BriefModelOutput['review_focus']; dropped: number } {
  const kept = items.flatMap((item) => {
    const file = normalizePath(item.file, set);
    return file ? [{ ...item, file }] : [];
  });
  return { items: kept, dropped: items.length - kept.length };
}

/** Blast is missing when it failed or says it has nothing to go on. */
export function isBlastMissing(blast: BlastResponse | null): boolean {
  return blast === null || (blast.degraded && (blast.reason === 'flag_off' || blast.reason === 'no_data'));
}

/** PR files plus, when blast is available, the files of the blast map. */
export function groundingSet(
  prPaths: readonly string[],
  blast: BlastResponse | null,
): Set<string> {
  const set = new Set(prPaths);
  if (blast && !isBlastMissing(blast)) {
    for (const s of blast.changed_symbols) set.add(s.file);
    for (const d of blast.downstream) for (const c of d.callers) set.add(c.file);
  }
  return set;
}

/** Caller lines per file, in blast order; empty when blast is missing. */
export function callerLinesByFile(blast: BlastResponse | null): Map<string, number[]> {
  const lines = new Map<string, number[]>();
  if (!blast || isBlastMissing(blast)) return lines;
  for (const d of blast.downstream) {
    for (const c of d.callers) {
      const list = lines.get(c.file);
      if (list) list.push(c.line);
      else lines.set(c.file, [c.line]);
    }
  }
  return lines;
}

// ---------- Lines ----------

export interface LineContext {
  /** One entry per PR file (empty without a patch): a path absent here is blast-only. */
  ranges: ReadonlyMap<string, readonly LineRange[]>;
  findingLines: ReadonlyMap<string, readonly number[]>;
  callerLines: ReadonlyMap<string, readonly number[]>;
}

/**
 * A line the facts know is kept; otherwise the start of the nearest changed
 * range, or the first caller line of a blast-only file. Always >= 1.
 */
export function snapLine(path: string, line: number, context: LineContext): number {
  const ranges = context.ranges.get(path);
  const callers = context.callerLines.get(path) ?? [];
  const known =
    ranges?.some((r) => line >= r.start && line <= r.end) ||
    context.findingLines.get(path)?.includes(line) ||
    callers.includes(line);
  if (!known) {
    const distance = (r: LineRange) => (line < r.start ? r.start - line : line - r.end);
    let nearest: LineRange | undefined;
    for (const r of ranges ?? []) {
      if (!nearest || distance(r) < distance(nearest)) nearest = r;
    }
    if (nearest) return nearest.start;
    if (ranges === undefined && callers.length > 0) return Math.max(1, callers[0]!);
  }
  return Math.max(1, line);
}

// ---------- Clamping ----------

/** `slice(0, max)` that never leaves half of a surrogate pair (jsonb rejects one). */
export function cutChars(s: string, max: number): string {
  const out = s.slice(0, Math.max(0, max));
  const last = out.charCodeAt(out.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? out.slice(0, -1) : out;
}

/** Trimmed, without NUL (jsonb rejects it), at most `max` chars including "…". */
function clip(text: string, max: number): string {
  const clean = text.replaceAll('\u0000', '').trim();
  return clean.length <= max ? clean : `${cutChars(clean, max - 1)}…`;
}

/**
 * The output limits of the brief, keeping the model's order. A focus item with
 * an empty reason is dropped; an empty summary stays empty for the caller to reject.
 */
export function clampBrief(out: BriefModelOutput): BriefModelOutput {
  return {
    summary: clip(out.summary, BRIEF_LIMITS.SUMMARY_MAX_CHARS),
    risks: out.risks.slice(0, BRIEF_LIMITS.RISKS_MAX).map((r) => ({
      kind: r.kind.replaceAll('\u0000', ''),
      title: clip(r.title, BRIEF_LIMITS.RISK_TITLE_MAX_CHARS),
      explanation: clip(r.explanation, BRIEF_LIMITS.RISK_EXPLANATION_MAX_CHARS),
      severity: r.severity,
      file_refs: r.file_refs.slice(0, BRIEF_LIMITS.FILE_REFS_MAX),
    })),
    review_focus: out.review_focus
      .map((f) => ({ ...f, reason: clip(f.reason, BRIEF_LIMITS.FOCUS_REASON_MAX_CHARS) }))
      .filter((f) => f.reason.length > 0)
      .slice(0, BRIEF_LIMITS.FOCUS_MAX),
  };
}

// ---------- Prompt facts ----------

const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Smart-diff role order (files without a role last), most changed first, then path. */
export function orderDiffFiles<T extends { path: string; additions: number; deletions: number }>(
  files: readonly T[],
  roles: ReadonlyMap<string, SmartDiffRole>,
): T[] {
  const rank = (path: string) => {
    const role = roles.get(path);
    return role ? SmartDiffRole.options.indexOf(role) : SmartDiffRole.options.length;
  };
  return [...files].sort(
    (a, b) =>
      rank(a.path) - rank(b.path) ||
      b.additions + b.deletions - (a.additions + a.deletions) ||
      byCodePoint(a.path, b.path),
  );
}

export interface MissingFacts {
  hasIntent: boolean;
  blast: BlastResponse | null;
  description: string | null | undefined;
  /** The issue the description references, and whether it was fetched. */
  linkedIssue: { number: number | null; fetched: boolean };
  specsSent: number;
}

export function missingInputs(facts: MissingFacts): BriefInputKind[] {
  const missing: BriefInputKind[] = [];
  if (!facts.hasIntent) missing.push('intent');
  if (isBlastMissing(facts.blast)) missing.push('blast');
  if (!facts.description?.trim()) missing.push('description');
  if (facts.linkedIssue.number !== null && !facts.linkedIssue.fetched) missing.push('linked_issue');
  if (facts.specsSent === 0) missing.push('specs');
  return missing;
}
