import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { EvalExpectation, EvalPrMeta } from '@devdigest/shared';

/**
 * Eval cases data-access. Workspace-scoped throughout; cases are addressed by
 * agent (`agent_id`) or by their own id, always together with the workspace.
 */

export type EvalCaseRow = typeof t.evalCases.$inferSelect;

export interface CaseValues {
  name: string;
  inputDiff: string;
  inputMeta: EvalPrMeta | null;
  expectedOutput: EvalExpectation[];
  notes: string | null;
  sourceFindingId: string | null;
}

export interface LatestResult {
  caseId: string;
  status: 'passed' | 'failed' | 'error';
  got: number;
  finishedAt: Date;
  durationMs: number | null;
  costUsd: number | null;
}

export interface FindingForDraft {
  file: string;
  startLine: number;
  endLine: number;
  severity: string;
  category: string;
  title: string;
  body: string;
  agentId: string | null;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
  prId: string;
  prTitle: string;
  prBody: string | null;
}

export class EvalsRepository {
  constructor(private db: Db) {}

  /** The agent's id when it exists in the workspace. */
  async findAgent(workspaceId: string, agentId: string): Promise<{ id: string } | undefined> {
    const [row] = await this.db
      .select({ id: t.agents.id })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    return row;
  }

  listCases(workspaceId: string, agentId: string): Promise<EvalCaseRow[]> {
    return this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agentId)))
      .orderBy(asc(sql`lower(${t.evalCases.name})`), asc(t.evalCases.id));
  }

  async getCase(workspaceId: string, id: string): Promise<EvalCaseRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)));
    return row;
  }

  /** Latest result per case, across every run scope, ordered by `finished_at`. */
  async latestResults(workspaceId: string, caseIds: string[]): Promise<Map<string, LatestResult>> {
    if (caseIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([t.evalCaseResults.caseId], {
        caseId: t.evalCaseResults.caseId,
        status: t.evalCaseResults.status,
        got: sql<number>`jsonb_array_length(${t.evalCaseResults.findings})`.mapWith(Number),
        finishedAt: t.evalCaseResults.finishedAt,
        durationMs: t.evalCaseResults.durationMs,
        costUsd: t.evalCaseResults.costUsd,
      })
      .from(t.evalCaseResults)
      .innerJoin(t.evalSuiteRuns, eq(t.evalSuiteRuns.id, t.evalCaseResults.runId))
      .where(
        and(
          eq(t.evalSuiteRuns.workspaceId, workspaceId),
          inArray(t.evalCaseResults.caseId, caseIds),
        ),
      )
      .orderBy(t.evalCaseResults.caseId, desc(t.evalCaseResults.finishedAt));
    return new Map(rows.map((r) => [r.caseId, r]));
  }

  /** Names of the agent's cases, optionally without one case (the one being updated). */
  async caseNames(workspaceId: string, agentId: string, exceptId?: string): Promise<string[]> {
    const rows = await this.db
      .select({ name: t.evalCases.name })
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          eq(t.evalCases.agentId, agentId),
          exceptId ? ne(t.evalCases.id, exceptId) : undefined,
        ),
      );
    return rows.map((r) => r.name);
  }

  async insertCase(workspaceId: string, agentId: string, v: CaseValues): Promise<EvalCaseRow> {
    const [row] = await this.db
      .insert(t.evalCases)
      .values({ workspaceId, agentId, ownerKind: 'agent', ownerId: agentId, ...v })
      .returning();
    return row!;
  }

  async updateCase(workspaceId: string, id: string, v: CaseValues): Promise<EvalCaseRow | undefined> {
    const [row] = await this.db
      .update(t.evalCases)
      .set({ ...v, updatedAt: new Date() })
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
      .returning();
    return row;
  }

  async deleteCase(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
      .returning({ id: t.evalCases.id });
    return rows.length > 0;
  }

  /** finding ⋈ review (workspace) ⋈ PR: what a case draft is built from. */
  async findingForDraft(workspaceId: string, findingId: string): Promise<FindingForDraft | undefined> {
    const [row] = await this.db
      .select({
        file: t.findings.file,
        startLine: t.findings.startLine,
        endLine: t.findings.endLine,
        severity: t.findings.severity,
        category: t.findings.category,
        title: t.findings.title,
        body: t.findings.rationale,
        agentId: t.reviews.agentId,
        acceptedAt: t.findings.acceptedAt,
        dismissedAt: t.findings.dismissedAt,
        prId: t.pullRequests.id,
        prTitle: t.pullRequests.title,
        prBody: t.pullRequests.body,
      })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.reviews.prId))
      .where(and(eq(t.reviews.workspaceId, workspaceId), eq(t.findings.id, findingId)));
    return row;
  }
}
