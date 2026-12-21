import type { EvalCaseResult, EvalCaseStatus, EvalExpectation, EvalMatchLabel } from '@devdigest/shared';

/**
 * Mechanical eval scoring (spec eval-pipeline §10.3). Pure: no I/O, no LLM parameter.
 * Ranges are compared with interval arithmetic, never by iterating start..end.
 */

export interface GroundedFinding {
  file: string;
  start_line: number;
  end_line: number;
  severity: EvalCaseResult['findings'][number]['severity'];
  category: EvalCaseResult['findings'][number]['category'];
  title: string;
}

export interface LineRange {
  start: number;
  end: number;
}

/** Strip one leading `a/`, `b/` or `./`; case is preserved (spec §3 Match). */
export function normalizePath(path: string): string {
  if (path.startsWith('./')) return path.slice(2);
  if (path.startsWith('a/') || path.startsWith('b/')) return path.slice(2);
  return path;
}

/** Inclusive interval overlap by arithmetic. */
export function overlaps(a: LineRange, b: LineRange): boolean {
  return a.start <= b.end && b.start <= a.end;
}

function matches(exp: EvalExpectation, f: GroundedFinding): boolean {
  if (normalizePath(exp.file) !== normalizePath(f.file)) return false;
  return overlaps(
    { start: exp.start_line, end: exp.end_line ?? exp.start_line },
    { start: f.start_line, end: f.end_line },
  );
}

/** Per-case score plus the counters `aggregateRun` needs. */
export interface CaseScore {
  status: Extract<EvalCaseStatus, 'passed' | 'failed'>;
  findings: Array<GroundedFinding & { match: EvalMatchLabel }>;
  matched_must_find: number;
  must_find_total: number;
  must_not_flag_hits: number;
  invalid_citations: number;
  true_positives: number;
  false_positives: number;
  grounded: number;
}

export function scoreCase(
  expectations: readonly EvalExpectation[],
  grounded: readonly GroundedFinding[],
  droppedCount: number,
): CaseScore {
  const mustFind = expectations.filter((e) => e.kind === 'must_find');
  const mustNot = expectations.filter((e) => e.kind === 'must_not_flag');
  const noFindingsCase = expectations.length === 0;

  const matched = new Set<EvalExpectation>();
  let tp = 0;
  let fp = 0;
  let hits = 0;

  const findings = grounded.map((f) => {
    const hitFind = mustFind.filter((e) => matches(e, f));
    const hitNot = mustNot.filter((e) => matches(e, f));
    hitFind.forEach((e) => matched.add(e));
    hits += hitNot.length;
    let match: EvalMatchLabel = 'none';
    if (hitNot.length > 0 || noFindingsCase) {
      fp += 1;
      match = hitNot.length > 0 ? 'must_not_flag' : 'none';
    } else if (hitFind.length > 0) {
      tp += 1;
      match = 'must_find';
    }
    return { ...f, match };
  });

  const passed =
    matched.size === mustFind.length && hits === 0 && (!noFindingsCase || grounded.length === 0);

  return {
    status: passed ? 'passed' : 'failed',
    findings,
    matched_must_find: matched.size,
    must_find_total: mustFind.length,
    must_not_flag_hits: hits,
    invalid_citations: droppedCount,
    true_positives: tp,
    false_positives: fp,
    grounded: grounded.length,
  };
}

/** One executed case as seen by the aggregate. Errored cases carry no score. */
export type CaseOutcome =
  | { status: 'error'; cost_usd: number | null }
  | ({ status: 'passed' | 'failed'; cost_usd: number | null } & Pick<
      CaseScore,
      'matched_must_find' | 'must_find_total' | 'true_positives' | 'false_positives' | 'grounded' | 'invalid_citations'
    >);

export interface RunAggregate {
  recall: number | null;
  precision: number | null;
  citation_accuracy: number | null;
  invalid_citations: number;
  cases_passed: number;
  cases_errored: number;
  trials: number;
  cost_usd: number | null;
}

function ratio(num: number, den: number): number | null {
  return den === 0 ? null : num / den;
}

export function aggregateRun(results: readonly CaseOutcome[]): RunAggregate {
  let matched = 0;
  let mustFind = 0;
  let tp = 0;
  let fp = 0;
  let grounded = 0;
  let invalid = 0;
  let passed = 0;
  let errored = 0;
  let cost: number | null = 0;

  for (const r of results) {
    cost = cost === null || r.cost_usd === null ? null : cost + r.cost_usd;
    if (r.status === 'error') {
      errored += 1;
      continue;
    }
    if (r.status === 'passed') passed += 1;
    matched += r.matched_must_find;
    mustFind += r.must_find_total;
    tp += r.true_positives;
    fp += r.false_positives;
    grounded += r.grounded;
    invalid += r.invalid_citations;
  }

  return {
    recall: ratio(matched, mustFind),
    precision: ratio(tp, tp + fp),
    citation_accuracy: ratio(grounded, grounded + invalid),
    invalid_citations: invalid,
    cases_passed: passed,
    cases_errored: errored,
    trials: results.length,
    cost_usd: cost,
  };
}
