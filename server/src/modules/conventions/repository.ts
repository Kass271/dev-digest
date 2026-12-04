import { and, asc, eq } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';

export type ConventionRow = typeof t.conventions.$inferSelect;

export interface NewConvention {
  rule: string;
  evidencePath: string;
  evidenceSnippet: string;
  confidence: number;
}

/**
 * Conventions repository — all SQL for `conventions`. Every query filters by
 * `workspace_id`; writes take `tx` so the service owns the transaction.
 */
export class ConventionsRepository {
  constructor(private db: Db) {}

  async listForRepo(workspaceId: string, repoId: string): Promise<ConventionRow[]> {
    return this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
      .orderBy(asc(t.conventions.accepted), asc(t.conventions.rule));
  }

  async getById(workspaceId: string, id: string, tx: DbOrTx = this.db) {
    const [row] = await tx
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)));
    return row as ConventionRow | undefined;
  }

  /** Re-scan: drop the repo's NOT-accepted candidates, insert the new ones. */
  async replaceCandidates(
    workspaceId: string,
    repoId: string,
    rows: NewConvention[],
    tx: DbOrTx,
  ): Promise<void> {
    await tx
      .delete(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.accepted, false),
        ),
      );
    if (rows.length === 0) return;
    await tx.insert(t.conventions).values(rows.map((r) => ({ ...r, workspaceId, repoId })));
  }

  async updateRule(
    workspaceId: string,
    id: string,
    rule: string,
    tx: DbOrTx = this.db,
  ): Promise<ConventionRow | undefined> {
    const [row] = await tx
      .update(t.conventions)
      .set({ rule })
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning();
    return row;
  }

  async setAccepted(workspaceId: string, id: string, tx: DbOrTx = this.db) {
    const [row] = await tx
      .update(t.conventions)
      .set({ accepted: true })
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning();
    return row as ConventionRow | undefined;
  }

  async deleteById(workspaceId: string, id: string, tx: DbOrTx = this.db): Promise<boolean> {
    const rows = await tx
      .delete(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning({ id: t.conventions.id });
    return rows.length > 0;
  }

  /** All accepted conventions of the workspace with their repo's full name. */
  async listAccepted(workspaceId: string, tx: DbOrTx = this.db) {
    return tx
      .select({
        repo: t.repos.fullName,
        rule: t.conventions.rule,
        evidencePath: t.conventions.evidencePath,
      })
      .from(t.conventions)
      .innerJoin(t.repos, eq(t.repos.id, t.conventions.repoId))
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.repos.workspaceId, workspaceId),
          eq(t.conventions.accepted, true),
        ),
      )
      .orderBy(asc(t.repos.fullName), asc(t.conventions.rule));
  }
}
