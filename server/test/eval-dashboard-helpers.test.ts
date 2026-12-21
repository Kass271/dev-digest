import { describe, it, expect } from 'vitest';
import type { EvalRunSummary } from '@devdigest/shared';
import {
  computeDelta,
  computeAlert,
  toTrendPoint,
  sparkline,
  rangeStart,
} from '../src/modules/evals/dashboard-helpers.js';

const run = (o: Partial<EvalRunSummary> = {}): EvalRunSummary => ({
  id: 'r', agent_id: 'a', agent_name: 'Sec', scope: 'all', status: 'completed',
  started_at: '2026-12-01T00:00:00.000Z', finished_at: '2026-12-01T00:01:00.000Z',
  agent_version: 1, provider: 'p', model: 'm', dataset_version: 'ds-aaaa0001',
  cases_total: 10, cases_done: 10, cases_passed: 8, cases_errored: 0, trials: 10,
  recall: 0.8, precision: 0.93, citation_accuracy: 0.9, invalid_citations: 1,
  cost_usd: 0.1, duration_ms: 1000, error: null, ...o,
});

describe('computeDelta', () => {
  it('all null without a previous run or on a dataset change', () => {
    const nulls = { recall: null, precision: null, citation_accuracy: null };
    // No baseline to compare with.
    expect(computeDelta(run(), null)).toEqual(nulls);
    // Different case sets are not comparable.
    expect(computeDelta(run(), run({ dataset_version: 'ds-bbbb0002' }))).toEqual(nulls);
  });

  it('subtracts per metric and nulls a field when either side is null', () => {
    const d = computeDelta(
      run({ precision: 0.91, recall: 0.9, citation_accuracy: null }),
      run({ precision: 0.93, recall: null }),
    );
    // Float noise is rounded away; null propagates per field.
    expect(d).toEqual({ recall: null, precision: -0.02, citation_accuracy: null });
  });
});

describe('computeAlert (AC-35 unit level)', () => {
  it('v6 -> v7, same dataset: regression listing every changed metric', () => {
    const v6 = run({ agent_version: 6, precision: 0.93, recall: 0.8, citation_accuracy: 0.9 });
    const v7 = run({ agent_version: 7, precision: 0.91, recall: 0.85, citation_accuracy: 0.95 });
    const alert = computeAlert(v7, v6);
    // Exactly the 0.02 drop triggers; rises are listed too.
    expect(alert?.kind).toBe('regression');
    expect(alert?.agent_version).toBe(7);
    expect(alert?.previous_version).toBe(6);
    expect(alert?.metrics).toEqual([
      { metric: 'recall', delta: 0.05 },
      { metric: 'precision', delta: -0.02 },
      { metric: 'citation_accuracy', delta: 0.05 },
    ]);
  });

  it('a drop below the threshold gives no alert', () => {
    // 0.01 drop is tolerated.
    expect(computeAlert(run({ precision: 0.92 }), run({ agent_version: 0 }))).toBeNull();
  });

  it('null metrics never trigger a regression', () => {
    // Null on either side is not a drop.
    expect(computeAlert(run({ precision: null }), run())).toBeNull();
  });

  it('different dataset: dataset_changed with null deltas', () => {
    const v6 = run({ agent_version: 6 });
    const v7 = run({ agent_version: 7, dataset_version: 'ds-bbbb0002', precision: 0.5 });
    // No regression is reported across case sets.
    expect(computeAlert(v7, v6)).toEqual({
      kind: 'dataset_changed', agent_version: 7, previous_version: 6, metrics: [],
    });
    expect(computeDelta(v7, v6).precision).toBeNull();
  });

  it('v5(ds-a) v6(ds-b) v7(ds-a): v7 compared with v6 only', () => {
    const v6 = run({ agent_version: 6, dataset_version: 'ds-b' });
    const v7 = run({ agent_version: 7, dataset_version: 'ds-a', precision: 0.91 });
    // Immediately previous run decides, not v5.
    expect(computeAlert(v7, v6)?.kind).toBe('dataset_changed');
  });

  it('no previous run gives no alert', () => {
    // First run ever.
    expect(computeAlert(run(), null)).toBeNull();
  });
});

describe('trend, sparkline, range', () => {
  it('toTrendPoint maps a run and computes pass_rate', () => {
    const p = toTrendPoint(run({ id: 'x', cases_passed: 5, cases_total: 10 }));
    // started_at becomes ran_at.
    expect(p.run_id).toBe('x');
    expect(p.ran_at).toBe('2026-12-01T00:00:00.000Z');
    expect(p.pass_rate).toBe(0.5);
    // Null passed count gives a null rate.
    expect(toTrendPoint(run({ cases_passed: null })).pass_rate).toBeNull();
  });

  it('sparkline keeps the last n runs chronologically', () => {
    const runs = [3, 1, 2].map((d) =>
      run({ started_at: `2026-12-0${d}T00:00:00.000Z`, recall: d / 10 }),
    );
    // Sorted ascending, last 2 kept.
    expect(sparkline(runs, 2)).toEqual([0.2, 0.3]);
    // Null values stay null.
    expect(sparkline([run({ recall: null })], 10)).toEqual([null]);
  });

  it('rangeStart subtracts whole days from the injected now', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    // 30 days back.
    expect(rangeStart(now, 30).toISOString()).toBe('2026-11-20T12:00:00.000Z');
    expect(rangeStart(now, 7).toISOString()).toBe('2026-12-13T12:00:00.000Z');
  });
});
