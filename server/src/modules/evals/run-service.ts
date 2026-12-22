import type {
  EvalCaseResult,
  EvalConfigSnapshot,
  EvalDashboard,
  EvalExpectation,
  EvalOverview,
  EvalPrMeta,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunScope,
  EvalRunSummary,
} from '@devdigest/shared';
import { AppError, ConflictError, NotFoundError } from '../../platform/errors.js';
import { datasetVersion } from './dataset-version.js';
import {
  computeAlert,
  computeDelta,
  rangeStart,
  sparkline,
  toTrendPoint,
  type RangeDays,
} from './dashboard-helpers.js';
import { EVAL_LIMITS } from './constants.js';
import {
  EvalRunInProgressError,
  type EvalCaseResultRow,
  type EvalCaseSnapshot,
  type EvalLogger,
  type EvalRunReadStore,
  type EvalRunSnapshot,
  type EvalRunWithAgent,
  type NewEvalRun,
} from './ports.js';

export const EVAL_RUN_ERROR = {
  noEvalCases: 'no_eval_cases',
  inProgress: 'eval_run_in_progress',
} as const;

export interface EvalRunServicePorts {
  queries: EvalRunReadStore;
  store: { createRun(run: NewEvalRun): Promise<{ id: string; startedAt: Date }> };
  /** Effective skills (enabled, link order, latest version) of an agent. */
  skills(
    workspaceId: string,
    agentId: string,
  ): Promise<Array<{ name: string; version: number; body: string }>>;
  executor: { executeRun(runId: string, snapshot: EvalRunSnapshot): Promise<void> };
  logger: EvalLogger;
  now(): Date;
}

type CaseRowLike = {
  id: string;
  name: string;
  inputDiff: string | null;
  inputMeta: unknown;
  expectedOutput: unknown;
};

const toSnapshot = (c: CaseRowLike): EvalCaseSnapshot => ({
  id: c.id,
  name: c.name,
  input_diff: c.inputDiff ?? '',
  input_meta: (c.inputMeta as EvalPrMeta | null) ?? null,
  expected_output: (c.expectedOutput as EvalExpectation[] | null) ?? [],
});

/** Public summary of a stored run. `cases_passed` is null until the run has finished. */
export function toRunSummary({ run, agentName }: EvalRunWithAgent): EvalRunSummary {
  const config = run.config as EvalConfigSnapshot;
  return {
    id: run.id,
    agent_id: run.agentId,
    agent_name: agentName,
    scope: run.scope,
    status: run.status,
    started_at: run.startedAt.toISOString(),
    finished_at: run.finishedAt ? run.finishedAt.toISOString() : null,
    agent_version: config.agent_version,
    provider: config.provider,
    model: config.model,
    dataset_version: run.datasetVersion,
    cases_total: run.casesTotal,
    cases_done: run.casesDone,
    cases_passed: run.status === 'running' ? null : run.casesPassed,
    cases_errored: run.casesErrored,
    trials: run.trials,
    recall: run.recall,
    precision: run.precision,
    citation_accuracy: run.citationAccuracy,
    invalid_citations: run.invalidCitations,
    cost_usd: run.costUsd,
    duration_ms: run.durationMs,
    error: run.error,
  };
}

function toCaseResult(r: EvalCaseResultRow, alive: Set<string>): EvalCaseResult {
  const snap = r.snapshot as EvalCaseSnapshot;
  return {
    case_id: r.caseId,
    case_name: r.caseName,
    case_deleted: !alive.has(r.caseId),
    expectations: snap.expected_output ?? [],
    status: r.status,
    findings: r.findings as EvalCaseResult['findings'],
    matched_must_find: r.matchedMustFind,
    must_find_total: r.mustFindTotal,
    must_not_flag_hits: r.mustNotFlagHits,
    invalid_citations: r.invalidCitations,
    cost_usd: r.costUsd,
    duration_ms: r.durationMs,
    error: r.error,
  };
}

/** Eval runs: start (IF-6, IF-10), read (IF-7..IF-9) and the boot reaper. */
export class EvalRunService {
  constructor(private p: EvalRunServicePorts) {}

  /** IF-6 */
  async startRun(workspaceId: string, agentId: string, caseIds?: string[] | null): Promise<EvalRunSummary> {
    const agent = await this.p.queries.agentConfig(workspaceId, agentId);
    if (!agent) throw new NotFoundError();
    const ids = caseIds ? [...new Set(caseIds)] : null;
    const rows = await this.p.queries.casesOf(workspaceId, agentId, ids ?? undefined);
    if (ids && ids.length > 0 && rows.length !== ids.length) throw new NotFoundError();
    if (rows.length === 0) throw noCases();
    const scope: EvalRunScope = ids?.length === 1 ? 'case' : 'all';
    return this.begin(workspaceId, agent, rows.map(toSnapshot), scope);
  }

  /** IF-10: a full run for every agent with ≥ 1 case and no running run. */
  async runAll(workspaceId: string): Promise<EvalRunAllResult> {
    const agents = await this.p.queries.listAgents(workspaceId);
    const counts = await this.p.queries.caseCounts(workspaceId);
    const out: EvalRunAllResult = { started: [], skipped: [] };
    for (const agent of agents) {
      if (!counts.get(agent.id)) {
        out.skipped.push({ agent_id: agent.id, name: agent.name, reason: 'no_eval_cases' });
        continue;
      }
      try {
        const rows = await this.p.queries.casesOf(workspaceId, agent.id);
        if (rows.length === 0) throw noCases();
        out.started.push(await this.begin(workspaceId, agent, rows.map(toSnapshot), 'all'));
      } catch (err) {
        if (err instanceof AppError && err.code === EVAL_RUN_ERROR.inProgress) {
          out.skipped.push({ agent_id: agent.id, name: agent.name, reason: 'eval_run_in_progress' });
        } else if (err instanceof AppError && err.code === EVAL_RUN_ERROR.noEvalCases) {
          out.skipped.push({ agent_id: agent.id, name: agent.name, reason: 'no_eval_cases' });
        } else {
          throw err;
        }
      }
    }
    return out;
  }

  /** Freeze the snapshot, insert the `running` run, start the executor in the background. */
  private async begin(
    workspaceId: string,
    agent: {
      id: string;
      name: string;
      provider: string;
      model: string;
      systemPrompt: string;
      strategy: string;
      version: number;
    },
    cases: EvalCaseSnapshot[],
    scope: EvalRunScope,
  ): Promise<EvalRunSummary> {
    const skills = await this.p.skills(workspaceId, agent.id);
    const config: EvalConfigSnapshot = {
      provider: agent.provider,
      model: agent.model,
      system_prompt: agent.systemPrompt,
      strategy: agent.strategy,
      agent_version: agent.version,
      skills: skills.map((s) => ({ name: s.name, version: s.version })),
    };
    const dsVersion = datasetVersion(
      cases.map((c) => ({
        name: c.name,
        input_diff: c.input_diff,
        input_meta: c.input_meta,
        expected_output: c.expected_output,
      })),
    );
    let created: { id: string; startedAt: Date };
    try {
      created = await this.p.store.createRun({
        workspaceId,
        agentId: agent.id,
        scope,
        config,
        datasetVersion: dsVersion,
        casesTotal: cases.length,
      });
    } catch (err) {
      if (err instanceof EvalRunInProgressError) {
        throw new ConflictError(EVAL_RUN_ERROR.inProgress, 'This agent already has a running eval run');
      }
      throw err;
    }
    const snapshot: EvalRunSnapshot = {
      workspaceId,
      agentId: agent.id,
      agentName: agent.name,
      scope,
      datasetVersion: dsVersion,
      config,
      skills,
      cases,
    };
    // Background job: failure is state (the executor records it); never rethrow.
    void this.p.executor.executeRun(created.id, snapshot).catch(() => {
      this.p.logger.error({ runId: created.id }, 'eval run crashed');
    });
    // Built from what was just stored, not re-read: a fast run may already be done.
    return {
      id: created.id,
      agent_id: agent.id,
      agent_name: agent.name,
      scope,
      status: 'running',
      started_at: created.startedAt.toISOString(),
      finished_at: null,
      agent_version: config.agent_version,
      provider: config.provider,
      model: config.model,
      dataset_version: dsVersion,
      cases_total: cases.length,
      cases_done: 0,
      cases_passed: null,
      cases_errored: 0,
      trials: 1,
      recall: null,
      precision: null,
      citation_accuracy: null,
      invalid_citations: null,
      cost_usd: null,
      duration_ms: null,
      error: null,
    };
  }

  /** IF-8 */
  async getRunDetail(workspaceId: string, runId: string): Promise<EvalRunDetail> {
    const found = await this.p.queries.getRun(workspaceId, runId);
    if (!found) throw new NotFoundError();
    const results = await this.p.queries.resultsOf(runId);
    const alive = await this.p.queries.existingCaseIds(workspaceId, results.map((r) => r.caseId));
    return {
      ...toRunSummary(found),
      config: found.run.config as EvalConfigSnapshot,
      results: results.map((r) => toCaseResult(r, alive)),
    };
  }

  /** IF-7: full runs inside the range only. */
  async dashboard(workspaceId: string, agentId: string, days: RangeDays): Promise<EvalDashboard> {
    const agent = await this.p.queries.agentConfig(workspaceId, agentId);
    if (!agent) throw new NotFoundError();
    const since = rangeStart(this.p.now(), days);
    const casesTotal = (await this.p.queries.caseCounts(workspaceId)).get(agentId) ?? 0;
    const recent = await this.p.queries.fullRuns(workspaceId, {
      agentId,
      since,
      limit: EVAL_LIMITS.recentRunsAll,
    });
    const completed = (
      await this.p.queries.fullRuns(workspaceId, { agentId, since, status: 'completed', limit: 500 })
    ).map(toRunSummary);
    const current = completed[0] ?? null;
    const previous = completed[1] ?? null;
    return {
      owner_kind: 'agent',
      owner_id: agentId,
      cases_total: casesTotal,
      range_days: days,
      current,
      delta: computeDelta(current, previous),
      trend: [...completed].reverse().map(toTrendPoint),
      recent_runs: recent.map(toRunSummary),
      alert: computeAlert(current, previous),
    };
  }

  /** IF-9 */
  async overview(workspaceId: string): Promise<EvalOverview> {
    const agents = await this.p.queries.listAgents(workspaceId);
    const counts = await this.p.queries.caseCounts(workspaceId);
    const cards: EvalOverview['agents'] = [];
    for (const a of agents) {
      const runs = await this.p.queries.fullRuns(workspaceId, {
        agentId: a.id,
        limit: EVAL_LIMITS.sparklineRuns,
      });
      const casesTotal = counts.get(a.id) ?? 0;
      if (casesTotal === 0 && runs.length === 0) continue;
      const latestDone = runs.find((r) => r.run.status === 'completed');
      cards.push({
        agent_id: a.id,
        name: a.name,
        model: a.model,
        enabled: a.enabled,
        cases_total: casesTotal,
        latest: latestDone ? toRunSummary(latestDone) : runs[0] ? toRunSummary(runs[0]) : null,
        sparkline: sparkline(runs.filter((r) => r.run.status === 'completed').map(toRunSummary)),
      });
    }
    const recent = await this.p.queries.fullRuns(workspaceId, { limit: EVAL_LIMITS.recentRunsAll });
    return { agents: cards, recent_runs: recent.map(toRunSummary) };
  }

  /** Boot reaper: runs left `running` by a dead process become `failed/interrupted`. */
  reapStale(): Promise<number> {
    return this.p.queries.reapStale();
  }
}

function noCases(): AppError {
  return new AppError(EVAL_RUN_ERROR.noEvalCases, 'The agent has no eval cases to run', 422);
}
