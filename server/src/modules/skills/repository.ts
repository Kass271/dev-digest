import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { SkillRow, SkillVersionRow } from '../../db/rows.js';
import type { SkillSource, SkillType } from '@devdigest/shared';
import { INITIAL_SKILL_VERSION } from './constants.js';

export interface InsertSkill {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
  evidenceFiles?: string[] | null;
}

export interface SkillMetaPatch {
  name?: string;
  description?: string;
  type?: SkillType;
  enabled?: boolean;
}

/** A skill as the review engine needs it (effective = linked + enabled). */
export interface EffectiveSkillRow {
  id: string;
  name: string;
  version: number;
  body: string;
}

/**
 * Skills repository — all SQL for `skills` + `skill_versions`. Every query on
 * `skills` filters by `workspace_id`; `skill_versions` is reached only through
 * a workspace-checked skill. Write methods take `tx` so the service composes
 * them into one transaction.
 */
export class SkillsRepository {
  constructor(private db: Db) {}

  /** Workspace skills (name asc — a stable order) with how many agents link each. */
  async list(workspaceId: string): Promise<{ row: SkillRow; usedBy: number }[]> {
    const rows = await this.db
      // Count only agents of THIS workspace (same rule as usedBy()).
      .select({ row: t.skills, usedBy: count(t.agents.id) })
      .from(t.skills)
      .leftJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
      .leftJoin(
        t.agents,
        and(eq(t.agents.id, t.agentSkills.agentId), eq(t.agents.workspaceId, workspaceId)),
      )
      .where(eq(t.skills.workspaceId, workspaceId))
      .groupBy(t.skills.id)
      .orderBy(asc(t.skills.name));
    return rows.map((r) => ({ row: r.row, usedBy: Number(r.usedBy) }));
  }

  async getByName(workspaceId: string, name: string, tx: DbOrTx = this.db) {
    const [row] = await tx
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.name, name)));
    return row as SkillRow | undefined;
  }

  /** Replace a skill's evidence file list (extracted skills only). */
  async setEvidenceFiles(workspaceId: string, id: string, files: string[], tx: DbOrTx) {
    await tx
      .update(t.skills)
      .set({ evidenceFiles: files })
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)));
  }

  async getById(workspaceId: string, id: string, tx: DbOrTx = this.db) {
    const [row] = await tx
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)));
    return row as SkillRow | undefined;
  }

  /** Agents (same workspace) linking a skill — for "used by" + delete. */
  async usedBy(workspaceId: string, skillId: string, tx: DbOrTx = this.db) {
    return tx
      .select({ agent_id: t.agents.id, name: t.agents.name })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agentSkills.agentId, t.agents.id))
      .where(and(eq(t.agentSkills.skillId, skillId), eq(t.agents.workspaceId, workspaceId)))
      .orderBy(asc(t.agents.name));
  }

  /** Insert a skill at v1 and its v1 version row. */
  async insert(values: InsertSkill, tx: DbOrTx): Promise<SkillRow> {
    const [row] = await tx
      .insert(t.skills)
      .values({
        ...values,
        version: INITIAL_SKILL_VERSION,
        vettedAt: values.enabled ? new Date() : null,
      })
      .returning();
    await tx
      .insert(t.skillVersions)
      .values({ skillId: row!.id, version: INITIAL_SKILL_VERSION, body: values.body, note: '' });
    return row!;
  }

  /**
   * Metadata-only update. `updated_at` moves only for name/description/type —
   * a bare enabled toggle leaves it alone. First enable sets `vetted_at`.
   */
  async updateMeta(
    workspaceId: string,
    id: string,
    patch: SkillMetaPatch,
    tx: DbOrTx,
  ): Promise<SkillRow | undefined> {
    const touchesContent =
      patch.name !== undefined || patch.description !== undefined || patch.type !== undefined;
    // Nothing to set (e.g. a body-only edit) — Drizzle rejects an empty SET.
    if (!touchesContent && patch.enabled === undefined) return this.getById(workspaceId, id, tx);
    const [row] = await tx
      .update(t.skills)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.type !== undefined ? { type: patch.type } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.enabled === true ? { vettedAt: sql`coalesce(${t.skills.vettedAt}, now())` } : {}),
        ...(touchesContent ? { updatedAt: sql`now()` } : {}),
      })
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning();
    return row;
  }

  /**
   * Atomic body change: `version = version + 1` ONLY if the row is still at
   * `expectedVersion` (optimistic concurrency), then write the version row.
   * Returns undefined when the version moved (→ 409 in the service).
   */
  async bumpBody(
    workspaceId: string,
    id: string,
    expectedVersion: number,
    body: string,
    note: string,
    tx: DbOrTx,
  ): Promise<SkillRow | undefined> {
    const [row] = await tx
      .update(t.skills)
      .set({ body, version: sql`${t.skills.version} + 1`, updatedAt: sql`now()` })
      .where(
        and(
          eq(t.skills.workspaceId, workspaceId),
          eq(t.skills.id, id),
          eq(t.skills.version, expectedVersion),
        ),
      )
      .returning();
    if (!row) return undefined;
    await tx.insert(t.skillVersions).values({ skillId: id, version: row.version, body, note });
    return row;
  }

  async deleteById(workspaceId: string, id: string, tx: DbOrTx): Promise<boolean> {
    const rows = await tx
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  /** Versions of a skill (caller has already checked workspace ownership). */
  async listVersions(skillId: string): Promise<SkillVersionRow[]> {
    return this.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
  }

  async getVersion(skillId: string, version: number, tx: DbOrTx = this.db) {
    const [row] = await tx
      .select()
      .from(t.skillVersions)
      .where(and(eq(t.skillVersions.skillId, skillId), eq(t.skillVersions.version, version)));
    return row as SkillVersionRow | undefined;
  }

  /**
   * The skills a review run uses: linked to the agent, ENABLED, in link order,
   * at their latest version. Workspace-scoped on both the agent and the skill.
   */
  async effectiveForAgent(workspaceId: string, agentId: string): Promise<EffectiveSkillRow[]> {
    return this.db
      .select({
        id: t.skills.id,
        name: t.skills.name,
        version: t.skills.version,
        body: t.skills.body,
      })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(
        and(
          eq(t.agentSkills.agentId, agentId),
          eq(t.skills.workspaceId, workspaceId),
          eq(t.skills.enabled, true),
        ),
      )
      .orderBy(asc(t.agentSkills.order));
  }
}
