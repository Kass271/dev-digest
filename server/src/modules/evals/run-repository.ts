import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { PG_UNIQUE_VIOLATION } from './constants.js';
import {
  EvalRunInProgressError,
  type EvalCaseRecord,
  EvalRunFinish,
  EvalRunStore,
  NewEvalRun,
} from './ports.js';

/** Run persistence. Rows in, rows out; no business rules. */
export class EvalRunRepository implements EvalRunStore {
  constructor(private db: Db) {}

  async createRun(run: NewEvalRun): Promise<{ id: string; startedAt: Date }> {
    try {
      const [row] = await this.db
        .insert(t.evalSuiteRuns)
        .values({
          workspaceId: run.workspaceId,
          agentId: run.agentId,
          scope: run.scope,
          status: 'running',
          config: run.config,
          datasetVersion: run.datasetVersion,
          casesTotal: run.casesTotal,
        })
        .returning({ id: t.evalSuiteRuns.id, startedAt: t.evalSuiteRuns.startedAt });
      return row!;
    } catch (err) {
      if (hasCode(err, PG_UNIQUE_VIOLATION)) throw new EvalRunInProgressError();
      throw err;
    }
  }

  async updateProgress(runId: string, casesDone: number): Promise<void> {
    await this.db
      .update(t.evalSuiteRuns)
      .set({ casesDone })
      .where(eq(t.evalSuiteRuns.id, runId));
  }

  async saveCaseResult(runId: string, r: EvalCaseRecord): Promise<void> {
    await this.db.insert(t.evalCaseResults).values({
      runId,
      caseId: r.caseId,
      caseName: r.caseName,
      snapshot: r.snapshot,
      status: r.status,
      findings: r.findings,
      matchedMustFind: r.matchedMustFind,
      mustFindTotal: r.mustFindTotal,
      mustNotFlagHits: r.mustNotFlagHits,
      invalidCitations: r.invalidCitations,
      costUsd: r.costUsd,
      durationMs: r.durationMs,
      error: r.error,
    });
  }

  async finishRun(runId: string, f: EvalRunFinish): Promise<void> {
    await this.db
      .update(t.evalSuiteRuns)
      .set({
        status: f.status,
        finishedAt: sql`now()`,
        casesPassed: f.casesPassed,
        casesErrored: f.casesErrored,
        trials: f.trials,
        recall: f.recall,
        precision: f.precision,
        citationAccuracy: f.citationAccuracy,
        invalidCitations: f.invalidCitations,
        costUsd: f.costUsd,
        durationMs: f.durationMs,
        error: f.error,
      })
      .where(eq(t.evalSuiteRuns.id, runId));
  }
}

function hasCode(err: unknown, code: string): boolean {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === code || e?.cause?.code === code;
}
