import type { EvalAlert, EvalDashboard, EvalRunSummary, EvalTrendPoint } from '@devdigest/shared';
import { EVAL_LIMITS } from '@devdigest/shared';

/** Alert and delta rules live only here (spec D-5, FR-045, FR-066). Pure; `now` is injected. */

type Metric = 'recall' | 'precision' | 'citation_accuracy';
const METRICS: readonly Metric[] = ['recall', 'precision', 'citation_accuracy'];

export type RunMetrics = Pick<
  EvalRunSummary,
  Metric | 'dataset_version' | 'agent_version'
>;

type Delta = EvalDashboard['delta'];

/** Round away float noise (0.93 - 0.91 = 0.01999...). */
function diff(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Math.round((a - b) * 1e4) / 1e4;
}

export function computeDelta(latest: RunMetrics | null, previous: RunMetrics | null): Delta {
  if (!latest || !previous || latest.dataset_version !== previous.dataset_version) {
    return { recall: null, precision: null, citation_accuracy: null };
  }
  return {
    recall: diff(latest.recall, previous.recall),
    precision: diff(latest.precision, previous.precision),
    citation_accuracy: diff(latest.citation_accuracy, previous.citation_accuracy),
  };
}

/** `previous` must be the immediately previous completed full run. */
export function computeAlert(latest: RunMetrics | null, previous: RunMetrics | null): EvalAlert | null {
  if (!latest || !previous) return null;
  const base = { agent_version: latest.agent_version, previous_version: previous.agent_version };
  if (latest.dataset_version !== previous.dataset_version) {
    return { kind: 'dataset_changed', ...base, metrics: [] };
  }
  const delta = computeDelta(latest, previous);
  const metrics = METRICS.flatMap((metric) => {
    const d = delta[metric];
    return d === null || d === 0 ? [] : [{ metric, delta: d }];
  });
  const regressed = metrics.some((m) => m.delta <= -EVAL_LIMITS.alertDropThreshold);
  return regressed ? { kind: 'regression', ...base, metrics } : null;
}

export function toTrendPoint(run: EvalRunSummary): EvalTrendPoint {
  return {
    run_id: run.id,
    ran_at: run.started_at,
    agent_version: run.agent_version,
    model: run.model,
    dataset_version: run.dataset_version,
    trials: run.trials,
    recall: run.recall,
    precision: run.precision,
    citation_accuracy: run.citation_accuracy,
    pass_rate:
      run.cases_passed === null || run.cases_total === 0 ? null : run.cases_passed / run.cases_total,
    invalid_citations: run.invalid_citations,
    cost_usd: run.cost_usd,
  };
}

/** Last `n` runs in chronological order, one metric value (default recall) per run. */
export function sparkline(
  runs: readonly EvalRunSummary[],
  n: number = EVAL_LIMITS.sparklineRuns,
  metric: Metric = 'recall',
): Array<number | null> {
  return [...runs]
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
    .slice(-n)
    .map((r) => r[metric]);
}

export type RangeDays = (typeof EVAL_LIMITS.rangeDays)[number];

export function rangeStart(now: Date, days: RangeDays): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}
