import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  EvalExpectation,
  EvalPrMeta,
  EvalCase,
  EvalCaseInput,
  EvalCaseListItem,
  EvalCaseDraft,
  EvalConfigSnapshot,
  EvalRunSummary,
  EvalCaseResult,
  EvalRunDetail,
  EvalTrendPoint,
  EvalAlert,
  EvalDashboard,
  EvalOverview,
  EvalRunStartInput,
  EvalRunAllResult,
  EVAL_LIMITS,
} from '@devdigest/shared';

const expectation = { kind: 'must_find', file: 'a.ts', start_line: 3 } as const;
const summary = {
  id: 'r1',
  agent_id: 'a1',
  agent_name: 'Security',
  scope: 'all',
  status: 'completed',
  started_at: '2026-01-01T00:00:00Z',
  finished_at: '2026-01-01T00:01:00Z',
  agent_version: 2,
  provider: 'openrouter',
  model: 'm',
  dataset_version: 'abc',
  cases_total: 2,
  cases_done: 2,
  cases_passed: 1,
  cases_errored: 0,
  trials: 1,
  recall: 0.5,
  precision: null,
  citation_accuracy: null,
  invalid_citations: 0,
  cost_usd: null,
  duration_ms: 1000,
  error: null,
} as const;
const caseRow = {
  id: 'c1',
  owner_kind: 'agent',
  owner_id: 'a1',
  name: 'n',
  input_diff: 'd',
  input_meta: { title: 't' },
  expected_output: [expectation],
  source_finding_id: null,
} as const;
const result = {
  case_id: 'c1',
  case_name: 'n',
  case_deleted: false,
  expectations: [expectation],
  status: 'passed',
  findings: [
    {
      file: 'a.ts',
      start_line: 3,
      end_line: 3,
      severity: 'WARNING',
      category: 'bug',
      title: 't',
      match: 'must_find',
    },
  ],
  matched_must_find: 1,
  must_find_total: 1,
  must_not_flag_hits: 0,
  invalid_citations: 0,
  cost_usd: 0.01,
  duration_ms: 10,
  error: null,
} as const;
const config = {
  provider: 'openrouter',
  model: 'm',
  system_prompt: 'p',
  strategy: 'auto',
  agent_version: 2,
  skills: [{ name: 's', version: 1 }],
};

describe('eval contracts', () => {
  it('keeps both shared copies byte-identical (AC-12)', () => {
    const read = (root: string) =>
      readFileSync(resolve(__dirname, '..', '..', root, 'src/vendor/shared/contracts/eval.ts'), 'utf8');
    expect(read('server')).toBe(read('client'));
  });

  it('parses a valid sample of each type', () => {
    expect(EvalExpectation.parse(expectation)).toBeTruthy();
    expect(EvalPrMeta.parse({})).toBeTruthy();
    expect(EvalCase.parse(caseRow)).toBeTruthy();
    expect(
      EvalCaseInput.parse({ owner_kind: 'agent', name: 'n', input_diff: 'd', expected_output: [] }),
    ).toBeTruthy();
    expect(
      EvalCaseListItem.parse({
        ...caseRow,
        status: 'never_run',
        got: null,
        last_ran_at: null,
        last_duration_ms: null,
        last_cost_usd: null,
      }),
    ).toBeTruthy();
    expect(
      EvalCaseDraft.parse({
        owner_id: 'a1',
        name: 'n',
        input_diff: '',
        input_meta: null,
        expected_output: [expectation],
        source_finding_id: 'f1',
        warnings: ['diff_unavailable'],
      }),
    ).toBeTruthy();
    expect(EvalConfigSnapshot.parse(config)).toBeTruthy();
    expect(EvalRunSummary.parse(summary)).toBeTruthy();
    expect(EvalCaseResult.parse(result)).toBeTruthy();
    expect(EvalRunDetail.parse({ ...summary, config, results: [result] })).toBeTruthy();
    expect(EvalRunStartInput.parse({})).toEqual({});
    expect(EvalRunStartInput.parse({ case_ids: null })).toBeTruthy();
    expect(EvalRunAllResult.parse({ started: [summary], skipped: [] })).toBeTruthy();
    expect(
      EvalTrendPoint.parse({
        run_id: 'r1',
        ran_at: 'x',
        agent_version: 1,
        model: 'm',
        dataset_version: 'd',
        trials: 1,
        recall: null,
        precision: null,
        citation_accuracy: null,
        pass_rate: null,
        invalid_citations: null,
        cost_usd: null,
      }),
    ).toBeTruthy();
    expect(
      EvalAlert.parse({
        kind: 'regression',
        agent_version: 2,
        previous_version: 1,
        metrics: [{ metric: 'recall', delta: -0.1 }],
      }),
    ).toBeTruthy();
    expect(
      EvalOverview.parse({
        agents: [
          {
            agent_id: 'a1',
            name: 'n',
            model: 'm',
            enabled: true,
            cases_total: 1,
            latest: null,
            sparkline: [0.5, null],
          },
        ],
        recent_runs: [summary],
      }),
    ).toBeTruthy();
    expect(EVAL_LIMITS.nameMax).toBe(80);
  });

  it('bounds run-start case_ids to uuids and the per-agent case limit', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    // A list of valid uuids within the limit is accepted.
    expect(EvalRunStartInput.safeParse({ case_ids: [id] }).success).toBe(true);
    // A malformed id is rejected before it can reach the uuid column.
    expect(EvalRunStartInput.safeParse({ case_ids: ['not-a-uuid'] }).success).toBe(false);
    // One id more than casesPerAgentMax is rejected.
    const tooMany = Array.from({ length: EVAL_LIMITS.casesPerAgentMax + 1 }, () => id);
    expect(EvalRunStartInput.safeParse({ case_ids: tooMany }).success).toBe(false);
  });

  it('accepts a dashboard with all-null deltas', () => {
    const parsed = EvalDashboard.parse({
      owner_kind: 'agent',
      owner_id: 'a1',
      cases_total: 0,
      range_days: 30,
      current: null,
      delta: { recall: null, precision: null, citation_accuracy: null },
      trend: [],
      recent_runs: [],
      alert: null,
    });
    expect(parsed.delta.recall).toBeNull();
  });
});
