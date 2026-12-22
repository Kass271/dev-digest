import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { AgentRunConfig, EvalCaseResultRow, EvalRunReadStore, EvalRunWithAgent } from './ports.js';

/** Read side of the eval runs (every query filters `workspace_id`). */
export class EvalRunQueries implements EvalRunReadStore {
  constructor(private db: Db) {}

  async agentConfig(workspaceId: string, agentId: string): Promise<AgentRunConfig | undefined> {
    const [row] = await this.db
      .select({
        id: t.agents.id,
        name: t.agents.name,
        provider: t.agents.provider,
        model: t.agents.model,
        systemPrompt: t.agents.systemPrompt,
        strategy: t.agents.strategy,
        version: t.agents.version,
        enabled: t.agents.enabled,
      })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    return row;
  }

  /** Agents of the workspace in name order. */
  listAgents(workspaceId: string): Promise<AgentRunConfig[]> {
    return this.db
      .select({
        id: t.agents.id,
        name: t.agents.name,
        provider: t.agents.provider,
        model: t.agents.model,
        systemPrompt: t.agents.systemPrompt,
        strategy: t.agents.strategy,
        version: t.agents.version,
        enabled: t.agents.enabled,
      })
      .from(t.agents)
      .where(eq(t.agents.workspaceId, workspaceId))
      .orderBy(asc(sql`lower(${t.agents.name})`), asc(t.agents.id));
  }

  /** The agent's cases, all of them or the ones in `ids`, in name order. */
  casesOf(workspaceId: string, agentId: string, ids?: string[]) {
    return this.db
      .select()
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          eq(t.evalCases.agentId, agentId),
          ids ? inArray(t.evalCases.id, ids) : undefined,
        ),
      )
      .orderBy(asc(sql`lower(${t.evalCases.name})`), asc(t.evalCases.id));
  }

  /** Case count per agent (agents without cases are absent). */
  async caseCounts(workspaceId: string): Promise<Map<string, number>> {
    const rows = await this.db
      .select({ agentId: t.evalCases.agentId, n: sql<number>`count(*)`.mapWith(Number) })
      .from(t.evalCases)
      .where(eq(t.evalCases.workspaceId, workspaceId))
      .groupBy(t.evalCases.agentId);
    return new Map(rows.flatMap((r) => (r.agentId ? [[r.agentId, r.n] as const] : [])));
  }

  /** Ids of cases that still exist among `ids` (for `case_deleted`). */
  async existingCaseIds(workspaceId: string, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.db
      .select({ id: t.evalCases.id })
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), inArray(t.evalCases.id, ids)));
    return new Set(rows.map((r) => r.id));
  }

  async getRun(workspaceId: string, runId: string): Promise<EvalRunWithAgent | undefined> {
    const [row] = await this.db
      .select({ run: t.evalSuiteRuns, agentName: t.agents.name })
      .from(t.evalSuiteRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalSuiteRuns.agentId))
      .where(and(eq(t.evalSuiteRuns.workspaceId, workspaceId), eq(t.evalSuiteRuns.id, runId)));
    return row;
  }

  resultsOf(runId: string): Promise<EvalCaseResultRow[]> {
    return this.db
      .select()
      .from(t.evalCaseResults)
      .where(eq(t.evalCaseResults.runId, runId))
      .orderBy(asc(t.evalCaseResults.finishedAt), asc(t.evalCaseResults.id));
  }

  /**
   * Full runs (scope `all`), newest first. `since` limits by start time; `status`
   * limits to one status; `agentId` to one agent.
   */
  fullRuns(
    workspaceId: string,
    o: { agentId?: string; since?: Date; status?: 'completed'; limit: number },
  ): Promise<EvalRunWithAgent[]> {
    return this.db
      .select({ run: t.evalSuiteRuns, agentName: t.agents.name })
      .from(t.evalSuiteRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalSuiteRuns.agentId))
      .where(
        and(
          eq(t.evalSuiteRuns.workspaceId, workspaceId),
          eq(t.evalSuiteRuns.scope, 'all'),
          o.agentId ? eq(t.evalSuiteRuns.agentId, o.agentId) : undefined,
          o.since ? gte(t.evalSuiteRuns.startedAt, o.since) : undefined,
          o.status ? eq(t.evalSuiteRuns.status, o.status) : undefined,
        ),
      )
      .orderBy(desc(t.evalSuiteRuns.startedAt), desc(t.evalSuiteRuns.id))
      .limit(o.limit);
  }

  /** Fails every `running` run (boot reaper); returns how many. */
  async reapStale(): Promise<number> {
    const rows = await this.db
      .update(t.evalSuiteRuns)
      .set({ status: 'failed', error: 'interrupted', finishedAt: sql`now()` })
      .where(eq(t.evalSuiteRuns.status, 'running'))
      .returning({ id: t.evalSuiteRuns.id });
    return rows.length;
  }
}
