/* Pure helpers for the Case Editor: a bounded unified-diff reader and
   `validateDraft`, which mirrors the server rules (spec §9.2) in the same order.
   Nothing here loops over a line range — only over diff lines and hunks. */
import { parsePatch } from "../diff-viewer/helpers";
import {
  EXPECTATION_KINDS,
  FINDING_SKELETON,
  NEW_SIDE_HUNK_RE,
  OLD_SIDE_HUNK_RE,
  casesPerAgentMax,
  diffMaxChars,
  expectationsMax,
  nameMax,
  prDescriptionMax,
  prTitleMax,
} from "./constants";

export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  /** New-side [start, end] per hunk; a zero-length hunk is skipped. */
  hunks: Array<[number, number]>;
}

const stripPrefix = (p: string) => p.replace(/^[ab]\//, "");

/** Parse a unified diff into files with hunk ranges and +/− counts. */
export function parseDiffFiles(raw: string): DiffFile[] {
  type Acc = DiffFile & { lines: string[] };
  const files: Acc[] = [];
  let cur: Acc | undefined;
  let oldPath = "";
  let remOld = 0;
  let remNew = 0;
  const open = (path: string): Acc => {
    const f: Acc = { path, additions: 0, deletions: 0, hunks: [], lines: [] };
    files.push(f);
    return f;
  };
  for (const line of raw.split("\n")) {
    if (cur && (remOld > 0 || remNew > 0)) {
      cur.lines.push(line);
      const c = line[0];
      if (c === "+") remNew--;
      else if (c === "-") remOld--;
      else if (c !== "\\") {
        remOld--;
        remNew--;
      }
      continue;
    }
    if (line.startsWith("diff --git ")) {
      const m = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      cur = open(m ? m[2]! : "");
      oldPath = "";
    } else if (line.startsWith("--- ")) {
      oldPath = line.slice(4).trim();
    } else if (line.startsWith("+++ ")) {
      const np = line.slice(4).trim();
      const path = np === "/dev/null" ? stripPrefix(oldPath) : stripPrefix(np);
      if (cur && cur.hunks.length === 0) cur.path = path;
      else cur = open(path);
    } else if (line.startsWith("@@") && cur) {
      const n = NEW_SIDE_HUNK_RE.exec(line);
      if (!n) continue;
      const o = OLD_SIDE_HUNK_RE.exec(line);
      const start = parseInt(n[1]!, 10);
      const len = n[2] === undefined ? 1 : parseInt(n[2], 10);
      remNew = len;
      remOld = o && o[1] !== undefined ? parseInt(o[1], 10) : 1;
      if (len > 0) cur.hunks.push([start, start + len - 1]);
      cur.lines.push(line);
    }
  }
  return files
    .filter((f) => f.path)
    .map(({ lines, ...f }) => {
      const parsed = parsePatch(lines.join("\n"));
      return {
        ...f,
        additions: parsed.filter((l) => l.kind === "add").length,
        deletions: parsed.filter((l) => l.kind === "del").length,
      };
    });
}

export interface Issue {
  field: "name" | "meta" | "diff" | "expected";
  key: string;
  values?: Record<string, string | number>;
}

export interface DraftFields {
  name: string;
  diff: string;
  prTitle: string;
  prDescription: string;
  expectedText: string;
}

export interface DraftContext {
  /** Names of the agent's other cases (compared case-insensitively). */
  existingNames: string[];
  /** Cases already saved for the agent; the cap applies to a new case only. */
  caseCount: number;
  isNew: boolean;
}

export const skeletonText = (): string => JSON.stringify([FINDING_SKELETON], null, 2);

export function appendSkeleton(text: string): string {
  let list: unknown[] = [];
  try {
    const v: unknown = JSON.parse(text);
    if (Array.isArray(v)) list = v;
  } catch {
    /* unparseable text is replaced by a fresh list */
  }
  return JSON.stringify([...list, FINDING_SKELETON], null, 2);
}

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** First problem in the draft, or null. Order: invalid JSON → shape → rules. */
export function validateDraft(d: DraftFields, ctx: DraftContext): Issue | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(d.expectedText);
  } catch {
    return { field: "expected", key: "invalidJson" };
  }
  if (!Array.isArray(parsed)) return { field: "expected", key: "notArray" };
  for (let i = 0; i < parsed.length; i++) {
    const n = i + 1;
    const e = parsed[i] as Record<string, unknown> | null;
    if (typeof e !== "object" || e === null || Array.isArray(e)) return { field: "expected", key: "expectationNotObject", values: { n } };
    if (typeof e.kind !== "string" || !EXPECTATION_KINDS.includes(e.kind))
      return { field: "expected", key: "expectationKind", values: { n } };
    if (typeof e.file !== "string" || e.file.trim() === "")
      return { field: "expected", key: "expectationFileRequired", values: { n } };
    if (!isInt(e.start_line)) return { field: "expected", key: "expectationStartLine", values: { n } };
    if (e.end_line != null && !isInt(e.end_line)) return { field: "expected", key: "expectationEndLine", values: { n } };
  }
  const exps = parsed as Array<{ kind: string; file: string; start_line: number; end_line?: number | null }>;

  const name = d.name.trim();
  if (!name) return { field: "name", key: "nameRequired" };
  if (name.length > nameMax) return { field: "name", key: "nameTooLong", values: { max: nameMax } };
  if (ctx.existingNames.some((x) => x.trim().toLowerCase() === name.toLowerCase()))
    return { field: "name", key: "nameDuplicate" };
  if (d.prTitle.length > prTitleMax) return { field: "meta", key: "prTitleTooLong", values: { max: prTitleMax } };
  if (d.prDescription.length > prDescriptionMax)
    return { field: "meta", key: "prDescriptionTooLong", values: { max: prDescriptionMax } };
  // Size gate runs before any parsing.
  if (d.diff.length > diffMaxChars) return { field: "diff", key: "diffTooLarge", values: { max: diffMaxChars } };
  const files = parseDiffFiles(d.diff);
  if (files.length === 0) return { field: "diff", key: "invalidDiff" };
  if (exps.length > expectationsMax) return { field: "expected", key: "tooManyExpectations", values: { max: expectationsMax } };
  for (let i = 0; i < exps.length; i++) {
    const n = i + 1;
    const e = exps[i]!;
    const end = e.end_line ?? e.start_line;
    if (e.start_line < 1 || end < e.start_line) return { field: "expected", key: "expectationLineRange", values: { n } };
    const file = files.find((f) => f.path === e.file);
    if (!file) return { field: "expected", key: "expectationFileNotInDiff", values: { n } };
    if (e.kind === "must_find" && !file.hunks.some(([a, b]) => e.start_line <= b && end >= a))
      return { field: "expected", key: "expectationOutsideDiff", values: { n } };
  }
  if (ctx.isNew && ctx.caseCount >= casesPerAgentMax)
    return { field: "name", key: "tooManyCases", values: { max: casesPerAgentMax } };
  return null;
}

export function hasMustNotFlag(expectedText: string): boolean {
  try {
    const v: unknown = JSON.parse(expectedText);
    return Array.isArray(v) && v.some((e) => (e as { kind?: unknown } | null)?.kind === "must_not_flag");
  } catch {
    return false;
  }
}
