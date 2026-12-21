import { describe, it, expect } from 'vitest';
import type { EvalExpectation } from '@devdigest/shared';
import {
  normalizePath,
  overlaps,
  scoreCase,
  aggregateRun,
  type GroundedFinding,
  type CaseOutcome,
} from '../src/modules/evals/scoring.js';
import { datasetVersion } from '../src/modules/evals/dataset-version.js';

const must = (file: string, s: number, e = s): EvalExpectation => ({
  kind: 'must_find', file, start_line: s, end_line: e,
});
const not = (file: string, s: number, e = s): EvalExpectation => ({
  kind: 'must_not_flag', file, start_line: s, end_line: e,
});
const fnd = (file: string, s: number, e = s): GroundedFinding => ({
  file, start_line: s, end_line: e, severity: 'WARNING', category: 'security', title: 't',
});
const outcome = (s: ReturnType<typeof scoreCase>, cost: number | null = 0.01): CaseOutcome => ({
  status: s.status, cost_usd: cost, matched_must_find: s.matched_must_find,
  must_find_total: s.must_find_total, true_positives: s.true_positives,
  false_positives: s.false_positives, grounded: s.grounded, invalid_citations: s.invalid_citations,
});

describe('normalizePath / overlaps', () => {
  it('strips a/, b/, ./ and stays case-sensitive', () => {
    // Prefixes are removed, case is untouched.
    expect(normalizePath('./src/a.ts')).toBe('src/a.ts');
    expect(normalizePath('b/src/a.ts')).toBe('src/a.ts');
    expect(normalizePath('a/src/a.ts')).toBe('src/a.ts');
    expect(normalizePath('src/A.ts')).toBe('src/A.ts');
  });
  it('overlaps by arithmetic, inclusive', () => {
    // Touching ends share a line; adjacent ranges do not.
    expect(overlaps({ start: 1, end: 5 }, { start: 5, end: 9 })).toBe(true);
    expect(overlaps({ start: 1, end: 4 }, { start: 5, end: 9 })).toBe(false);
  });
});

describe('scoreCase', () => {
  it('AC-1: overlapping finding matches, recall 1, passes', () => {
    const s = scoreCase([must('src/config.ts', 12)], [fnd('src/config.ts', 10, 14)], 0);
    // The single must_find is matched by the wider finding.
    expect(s.status).toBe('passed');
    expect(s.matched_must_find).toBe(1);
    expect(aggregateRun([outcome(s)]).recall).toBe(1);
  });

  it('AC-2: other lines or other file do not match', () => {
    for (const f of [fnd('src/config.ts', 20, 22), fnd('src/other.ts', 12)]) {
      const s = scoreCase([must('src/config.ts', 12)], [f], 0);
      // Nothing matched, so the case fails with recall 0.
      expect(s.status).toBe('failed');
      expect(aggregateRun([outcome(s)]).recall).toBe(0);
    }
  });

  it('AC-3: must_not_flag hit gives precision 0.5 and fails case B', () => {
    const a = scoreCase([must('a.ts', 5)], [fnd('a.ts', 5)], 0);
    const b = scoreCase([not('b.ts', 3, 4)], [fnd('b.ts', 4)], 0);
    // One TP and one FP.
    expect(aggregateRun([outcome(a), outcome(b)]).precision).toBe(0.5);
    expect(b.status).toBe('failed');
    const b2 = scoreCase([not('b.ts', 3, 4)], [], 0);
    // Without B's finding precision is 1.0 and B passes.
    expect(aggregateRun([outcome(a), outcome(b2)]).precision).toBe(1);
    expect(b2.status).toBe('passed');
  });

  it('AC-4: no-findings case fails on a finding, passes on none', () => {
    const bad = scoreCase([], [fnd('a.ts', 1)], 0);
    // The finding is a false positive.
    expect(bad.status).toBe('failed');
    expect(bad.false_positives).toBe(1);
    // An empty result passes.
    expect(scoreCase([], [], 0).status).toBe('passed');
  });

  it('AC-6: null metrics when denominators are 0', () => {
    const agg = aggregateRun([outcome(scoreCase([], [], 0))]);
    // Nothing to divide by.
    expect(agg.recall).toBeNull();
    expect(agg.precision).toBeNull();
    expect(agg.citation_accuracy).toBeNull();
    expect(agg.invalid_citations).toBe(0);
  });

  it('AC-7: 3 grounded + 1 dropped gives accuracy 0.75', () => {
    const s = scoreCase([], [fnd('a.ts', 1), fnd('a.ts', 2), fnd('a.ts', 3)], 1);
    // 3 grounded of 4 produced.
    expect(aggregateRun([outcome(s)]).citation_accuracy).toBe(0.75);
    expect(s.invalid_citations).toBe(1);
  });

  it('AC-8: one finding matches several expectations; duplicates match once; both labels is FP', () => {
    const s1 = scoreCase([must('a.ts', 5), must('a.ts', 9)], [fnd('a.ts', 5, 10)], 0);
    // Both expectations matched by one finding.
    expect(s1.matched_must_find).toBe(2);
    const s2 = scoreCase([must('a.ts', 5)], [fnd('a.ts', 5), fnd('a.ts', 5)], 0);
    // Matched once, both findings are true positives.
    expect(s2.matched_must_find).toBe(1);
    expect(s2.true_positives).toBe(2);
    const s3 = scoreCase([must('a.ts', 5), not('a.ts', 5)], [fnd('a.ts', 5)], 0);
    // Expectation still matched, finding is FP, case fails.
    expect(s3.matched_must_find).toBe(1);
    expect(s3.false_positives).toBe(1);
    expect(s3.true_positives).toBe(0);
    expect(s3.status).toBe('failed');
    expect(s3.findings[0]?.match).toBe('must_not_flag');
  });

  it('AC-9: path normalisation on findings, case-sensitive', () => {
    for (const p of ['./src/a.ts', 'b/src/a.ts']) {
      // Prefixed paths still match.
      expect(scoreCase([must('src/a.ts', 3)], [fnd(p, 3)], 0).status).toBe('passed');
    }
    // A different letter case does not match.
    expect(scoreCase([must('src/a.ts', 3)], [fnd('src/A.ts', 3)], 0).status).toBe('failed');
  });

  it('labels unlabelled findings none and excludes them from precision', () => {
    const s = scoreCase([must('a.ts', 1)], [fnd('a.ts', 1), fnd('z.ts', 9)], 0);
    // Only the matched finding counts.
    expect(s.findings.map((f) => f.match)).toEqual(['must_find', 'none']);
    expect(s.true_positives).toBe(1);
    expect(s.false_positives).toBe(0);
  });

  it('scores a finding with end_line 2^31-1 instantly', () => {
    const t = Date.now();
    const s = scoreCase([must('a.ts', 7)], [fnd('a.ts', 1, 2 ** 31 - 1)], 0);
    // Interval arithmetic: no iteration over the range.
    expect(s.status).toBe('passed');
    expect(Date.now() - t).toBeLessThan(100);
  });

  it('takes no LLM or async dependency (AC-5 part 2)', () => {
    // Fixed arity of three plain arguments, synchronous result.
    expect(scoreCase.length).toBe(3);
    expect(scoreCase([], [], 0)).not.toBeInstanceOf(Promise);
  });
});

describe('aggregateRun', () => {
  it('excludes errored cases from metrics, counts them, trials = cases executed', () => {
    const ok = outcome(scoreCase([must('a.ts', 1)], [fnd('a.ts', 1)], 0));
    const agg = aggregateRun([ok, { status: 'error', cost_usd: 0.02 }]);
    // Error case only affects errored/trials/cost.
    expect(agg.cases_passed).toBe(1);
    expect(agg.cases_errored).toBe(1);
    expect(agg.trials).toBe(2);
    expect(agg.recall).toBe(1);
    expect(agg.cost_usd).toBeCloseTo(0.03);
  });

  it('cost is null when any case cost is null', () => {
    const ok = outcome(scoreCase([], [], 0), null);
    // One unknown cost makes the sum unknown.
    expect(aggregateRun([ok, outcome(scoreCase([], [], 0))]).cost_usd).toBeNull();
  });
});

describe('datasetVersion', () => {
  const c1 = { name: 'a', input_diff: 'd1', input_meta: null, expected_output: [must('a.ts', 1)] };
  const c2 = { name: 'b', input_diff: 'd2', input_meta: { title: 't' }, expected_output: [] };

  it('AC-11: order-independent, ds-xxxxxxxx format, changes with content', () => {
    // Same cases in either order give one version.
    expect(datasetVersion([c1, c2])).toBe(datasetVersion([c2, c1]));
    expect(datasetVersion([c1, c2])).toMatch(/^ds-[0-9a-f]{8}$/);
    // Editing one diff line changes it.
    expect(datasetVersion([{ ...c1, input_diff: 'd1x' }, c2])).not.toBe(datasetVersion([c1, c2]));
  });

  it('is independent of object key order', () => {
    const reordered = { expected_output: c1.expected_output, input_meta: null, input_diff: 'd1', name: 'a' };
    // Key order does not matter.
    expect(datasetVersion([reordered])).toBe(datasetVersion([c1]));
  });
});
