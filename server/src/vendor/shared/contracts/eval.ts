import { z } from 'zod';
import { Severity, FindingCategory } from './findings.js';
import { EvalOwnerKind } from './knowledge.js';

/**
 * Eval pipeline contracts (spec eval-pipeline §9.1, §9.3).
 *
 * Shapes only: domain rules (name length, line ranges, limits) are enforced by the
 * server service using `EVAL_LIMITS`, not by refinements here. The template
 * `EvalRun` / `EvalPerTrace` / `EvalRunRecord` / `EvalRunResult` stay untouched.
 */

// ---- Enums -----------------------------------------------------------------

export const EvalRunStatus = z.enum(['running', 'completed', 'failed']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

export const EvalRunScope = z.enum(['all', 'case']);
export type EvalRunScope = z.infer<typeof EvalRunScope>;

export const EvalCaseStatus = z.enum(['passed', 'failed', 'error']);
export type EvalCaseStatus = z.infer<typeof EvalCaseStatus>;

export const EvalMatchLabel = z.enum(['must_find', 'must_not_flag', 'none']);
export type EvalMatchLabel = z.infer<typeof EvalMatchLabel>;

/** Stored reason codes — raw provider or driver messages are never stored. */
export const EvalReasonCode = z.enum([
  'llm_unavailable',
  'llm_error',
  'timeout',
  'invalid_output',
  'interrupted',
]);
export type EvalReasonCode = z.infer<typeof EvalReasonCode>;

// ---- Limits (spec §9.3) ----------------------------------------------------

export const EVAL_LIMITS = {
  nameMin: 1,
  nameMax: 80,
  diffMaxChars: 100_000,
  expectationsMax: 20,
  prTitleMax: 300,
  prDescriptionMax: 10_000,
  casesPerAgentMax: 50,
  runningRunsPerAgent: 1,
  runStartsPerMinute: 10,
  trialsPerCase: 1,
  recentRunsAll: 20,
  sparklineRuns: 10,
  rangeDays: [7, 30, 90],
  rangeDaysDefault: 30,
  alertDropThreshold: 0.02,
  pollIntervalMs: 2000,
} as const;

// ---- Cases -----------------------------------------------------------------

export const EvalExpectation = z.object({
  kind: z.enum(['must_find', 'must_not_flag']),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int().nullish(),
  severity: Severity.nullish(),
  category: FindingCategory.nullish(),
  title: z.string().nullish(),
});
export type EvalExpectation = z.infer<typeof EvalExpectation>;

export const EvalPrMeta = z.object({
  title: z.string().nullish(),
  description: z.string().nullish(),
});
export type EvalPrMeta = z.infer<typeof EvalPrMeta>;

export const EvalCase = z.object({
  id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  input_diff: z.string(),
  input_meta: EvalPrMeta.nullable(),
  expected_output: z.array(EvalExpectation),
  notes: z.string().nullish(),
  source_finding_id: z.string().nullable(),
});
export type EvalCase = z.infer<typeof EvalCase>;

/** Create/update payload; the owner id comes from the route path. */
export const EvalCaseInput = z.object({
  owner_kind: EvalOwnerKind,
  name: z.string(),
  input_diff: z.string(),
  input_meta: EvalPrMeta.nullish(),
  expected_output: z.array(EvalExpectation),
  notes: z.string().nullish(),
  source_finding_id: z.string().nullish(),
});
export type EvalCaseInput = z.infer<typeof EvalCaseInput>;

export const EvalCaseListItem = EvalCase.extend({
  status: z.enum(['passed', 'failed', 'error', 'never_run']),
  got: z.number().int().nullable(),
  last_ran_at: z.string().nullable(),
  last_duration_ms: z.number().int().nullable(),
  last_cost_usd: z.number().nullable(),
});
export type EvalCaseListItem = z.infer<typeof EvalCaseListItem>;

export const EvalCaseDraft = z.object({
  owner_id: z.string(),
  name: z.string(),
  input_diff: z.string(),
  input_meta: EvalPrMeta.nullable(),
  expected_output: z.array(EvalExpectation),
  source_finding_id: z.string(),
  warnings: z.array(z.enum(['diff_unavailable'])),
});
export type EvalCaseDraft = z.infer<typeof EvalCaseDraft>;

// ---- Runs ------------------------------------------------------------------

export const EvalConfigSnapshot = z.object({
  provider: z.string(),
  model: z.string(),
  system_prompt: z.string(),
  strategy: z.string(),
  agent_version: z.number().int(),
  skills: z.array(z.object({ name: z.string(), version: z.number().int() })),
});
export type EvalConfigSnapshot = z.infer<typeof EvalConfigSnapshot>;

export const EvalRunSummary = z.object({
  id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  scope: EvalRunScope,
  status: EvalRunStatus,
  started_at: z.string(),
  finished_at: z.string().nullable(),
  agent_version: z.number().int(),
  provider: z.string(),
  model: z.string(),
  dataset_version: z.string(),
  cases_total: z.number().int(),
  cases_done: z.number().int(),
  cases_passed: z.number().int().nullable(),
  cases_errored: z.number().int(),
  trials: z.number().int(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  citation_accuracy: z.number().nullable(),
  invalid_citations: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  error: z.string().nullable(),
});
export type EvalRunSummary = z.infer<typeof EvalRunSummary>;

export const EvalCaseResult = z.object({
  case_id: z.string(),
  case_name: z.string(),
  case_deleted: z.boolean(),
  expectations: z.array(EvalExpectation),
  status: EvalCaseStatus,
  findings: z.array(
    z.object({
      file: z.string(),
      start_line: z.number().int(),
      end_line: z.number().int(),
      severity: Severity,
      category: FindingCategory,
      title: z.string(),
      match: EvalMatchLabel,
    }),
  ),
  matched_must_find: z.number().int(),
  must_find_total: z.number().int(),
  must_not_flag_hits: z.number().int(),
  invalid_citations: z.number().int(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  error: z.string().nullable(),
});
export type EvalCaseResult = z.infer<typeof EvalCaseResult>;

export const EvalRunDetail = EvalRunSummary.extend({
  config: EvalConfigSnapshot,
  results: z.array(EvalCaseResult),
});
export type EvalRunDetail = z.infer<typeof EvalRunDetail>;

/** Body of `POST /agents/:id/eval-runs`; omitted / null = all cases. */
export const EvalRunStartInput = z.object({
  case_ids: z.array(z.string().uuid()).max(EVAL_LIMITS.casesPerAgentMax).nullish(),
});
export type EvalRunStartInput = z.infer<typeof EvalRunStartInput>;

export const EvalRunAllResult = z.object({
  started: z.array(EvalRunSummary),
  skipped: z.array(
    z.object({
      agent_id: z.string(),
      name: z.string(),
      reason: z.enum(['no_eval_cases', 'eval_run_in_progress']),
    }),
  ),
});
export type EvalRunAllResult = z.infer<typeof EvalRunAllResult>;

// ---- Dashboard -------------------------------------------------------------

export const EvalTrendPoint = z.object({
  run_id: z.string(),
  ran_at: z.string(),
  agent_version: z.number().int(),
  model: z.string(),
  dataset_version: z.string(),
  trials: z.number().int(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  citation_accuracy: z.number().nullable(),
  pass_rate: z.number().nullable(),
  invalid_citations: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type EvalTrendPoint = z.infer<typeof EvalTrendPoint>;

export const EvalAlert = z.object({
  kind: z.enum(['regression', 'dataset_changed']),
  agent_version: z.number().int(),
  previous_version: z.number().int(),
  metrics: z.array(
    z.object({
      metric: z.enum(['recall', 'precision', 'citation_accuracy']),
      delta: z.number(),
    }),
  ),
});
export type EvalAlert = z.infer<typeof EvalAlert>;

export const EvalDashboard = z.object({
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  cases_total: z.number().int(),
  range_days: z.number().int(),
  current: EvalRunSummary.nullable(),
  delta: z.object({
    recall: z.number().nullable(),
    precision: z.number().nullable(),
    citation_accuracy: z.number().nullable(),
  }),
  trend: z.array(EvalTrendPoint),
  recent_runs: z.array(EvalRunSummary),
  alert: EvalAlert.nullable(),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;

export const EvalOverview = z.object({
  agents: z.array(
    z.object({
      agent_id: z.string(),
      name: z.string(),
      model: z.string(),
      enabled: z.boolean(),
      cases_total: z.number().int(),
      latest: EvalRunSummary.nullable(),
      sparkline: z.array(z.number().nullable()),
    }),
  ),
  recent_runs: z.array(EvalRunSummary),
});
export type EvalOverview = z.infer<typeof EvalOverview>;
