import type { EvalCaseInput } from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import { normalizePath } from './scoring.js';
import { EVAL_ERROR, EVAL_LIMITS, FALLBACK_CASE_NAME, type EvalErrorCode } from './constants.js';

/**
 * Pure rules of eval cases: what a case may contain, how a finding becomes a case
 * name, and which part of a diff belongs to one file. No I/O.
 */

export interface CaseViolation {
  code: EvalErrorCode;
  /** HTTP status: 409 for the duplicate name, 422 for everything else. */
  status: 409 | 422;
  message: string;
  details?: Record<string, unknown>;
}

const violation = (
  code: EvalErrorCode,
  message: string,
  details?: Record<string, unknown>,
  status: 409 | 422 = 422,
): CaseViolation => ({ code, status, message, ...(details ? { details } : {}) });

/**
 * First violated rule of a case payload, in the order of spec §9.2, or null.
 * `existingNames` are the names of the agent's OTHER cases; `caseCount` is how many
 * cases already count toward the per-agent limit (pass 0 on update).
 * Every length is checked before the diff is parsed, so parse work stays bounded.
 */
export function validateCaseInput(
  input: EvalCaseInput,
  existingNames: readonly string[],
  caseCount: number,
): CaseViolation | null {
  const name = input.name.trim();
  if (name.length < EVAL_LIMITS.nameMin) {
    return violation(EVAL_ERROR.nameRequired, 'Name is required');
  }
  if (name.length > EVAL_LIMITS.nameMax) {
    return violation(
      EVAL_ERROR.nameTooLong,
      `Name exceeds the limit of ${EVAL_LIMITS.nameMax}`,
      { limit: EVAL_LIMITS.nameMax },
    );
  }
  const lower = name.toLowerCase();
  if (existingNames.some((n) => n.trim().toLowerCase() === lower)) {
    return violation(
      EVAL_ERROR.duplicateCaseName,
      'A case with this name already exists for this agent',
      undefined,
      409,
    );
  }
  if (input.input_diff.length > EVAL_LIMITS.diffMaxChars) {
    return violation(
      EVAL_ERROR.diffTooLarge,
      `Diff exceeds the limit of ${EVAL_LIMITS.diffMaxChars}`,
      { limit: EVAL_LIMITS.diffMaxChars },
    );
  }
  const diff = parseUnifiedDiff(input.input_diff);
  if (diff.files.length === 0) {
    return violation(EVAL_ERROR.invalidDiff, 'The diff has no changed files');
  }
  const expectations = input.expected_output;
  if (expectations.length > EVAL_LIMITS.expectationsMax) {
    return violation(
      EVAL_ERROR.tooManyExpectations,
      `Expectations exceed the limit of ${EVAL_LIMITS.expectationsMax}`,
      { limit: EVAL_LIMITS.expectationsMax },
    );
  }
  const meta = input.input_meta;
  if (
    (meta?.title?.length ?? 0) > EVAL_LIMITS.prTitleMax ||
    (meta?.description?.length ?? 0) > EVAL_LIMITS.prDescriptionMax
  ) {
    return violation(EVAL_ERROR.prMetaTooLong, 'PR meta exceeds the limit', {
      title_limit: EVAL_LIMITS.prTitleMax,
      description_limit: EVAL_LIMITS.prDescriptionMax,
    });
  }

  for (const [i, e] of expectations.entries()) {
    const n = i + 1;
    const end = e.end_line ?? e.start_line;
    if (e.start_line < 1 || end < e.start_line) {
      return violation(
        EVAL_ERROR.invalidLineRange,
        `Expectation ${n}: line range is invalid`,
        { expectation: n },
      );
    }
    const file = normalizePath(e.file);
    const fileDiff = diff.files.find((f) => normalizePath(f.path) === file);
    if (!fileDiff) {
      return violation(
        EVAL_ERROR.expectationFileNotInDiff,
        `Expectation ${n}: file is not in the diff`,
        { expectation: n },
      );
    }
    if (e.kind === 'must_find') {
      // Walk the hunks' real new-side lines, never start..end (an end of 2^31-1 must stay instant).
      const intersects = fileDiff.hunks.some((h) =>
        h.newLineNumbers.some((line) => line >= e.start_line && line <= end),
      );
      if (!intersects) {
        return violation(
          EVAL_ERROR.expectationOutsideDiff,
          `Expectation ${n}: lines are outside the diff hunks, so it can never be found`,
          { expectation: n },
        );
      }
    }
  }

  if (caseCount >= EVAL_LIMITS.casesPerAgentMax) {
    return violation(
      EVAL_ERROR.tooManyCases,
      `Cases exceed the limit of ${EVAL_LIMITS.casesPerAgentMax}`,
      { limit: EVAL_LIMITS.casesPerAgentMax },
    );
  }
  if (input.owner_kind !== 'agent') {
    return violation(EVAL_ERROR.unsupportedOwnerKind, 'Only agent cases are supported');
  }
  return null;
}

/** kebab-case slug of a finding title, cut to the name limit. */
export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, EVAL_LIMITS.nameMax)
    .replace(/-+$/g, '');
  return slug || FALLBACK_CASE_NAME;
}

/** `base`, else `base-2`, `base-3` … the first not in `taken` (case-insensitive). */
export function nextFreeName(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const suffix = `-${i}`;
    const candidate = base.slice(0, EVAL_LIMITS.nameMax - suffix.length) + suffix;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** The unified text of one file in a raw diff ('' when the file is not in it). */
export function fileSectionOf(rawDiff: string, path: string): string {
  const want = normalizePath(path);
  const lines = rawDiff.split('\n');
  let start = -1;
  let found = '';
  const flush = (end: number) => {
    if (start >= 0 && !found) {
      const section = lines.slice(start, end);
      const plus = section.find((l) => l.startsWith('+++ '));
      const p = plus ? plus.slice(4).trim() : '';
      if (p !== '/dev/null' && normalizePath(p) === want) found = section.join('\n');
    }
  };
  for (const [i, line] of lines.entries()) {
    if (line.startsWith('diff --git')) {
      flush(i);
      start = i;
    }
  }
  flush(lines.length);
  return found;
}
