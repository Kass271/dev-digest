import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ContextRepo } from '../project-context/service.js';

export interface BriefStore {
  /** The stored value, unparsed (the service owns the contract); null when there is none. */
  get(workspaceId: string, prId: string): Promise<{ json: unknown } | null>;
  /** False when the workspace has no such PR; nothing is written then. */
  upsert(workspaceId: string, prId: string, json: unknown): Promise<boolean>;
}

/** One brief per PR. `pr_brief` has no `workspace_id`, so tenancy goes through `pull_requests`. */
export class BriefRepository implements BriefStore {
  constructor(private db: Db) {}

  async findRepo(workspaceId: string, repoId: string): Promise<ContextRepo | undefined> {
    const [row] = await this.db
      .select({
        id: t.repos.id,
        owner: t.repos.owner,
        name: t.repos.name,
        clonePath: t.repos.clonePath,
      })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  async get(workspaceId: string, prId: string): Promise<{ json: unknown } | null> {
    const [row] = await this.db
      .select({ json: t.prBrief.json })
      .from(t.prBrief)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prBrief.prId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prBrief.prId, prId)));
    return row ?? null;
  }

  async upsert(workspaceId: string, prId: string, json: unknown): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [pr] = await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
      if (!pr) return false;
      await tx
        .insert(t.prBrief)
        .values({ prId, json })
        .onConflictDoUpdate({ target: t.prBrief.prId, set: { json } });
      return true;
    });
  }
}
