import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

/**
 * Project-context repository — the attachment tables plus read-only lookups of
 * the repo, agent, skill and skill links they refer to. Every query filters by
 * `workspace_id`. No path ordering here: the service sorts in JS.
 */
export class ProjectContextRepository {
  constructor(private db: Db) {}

  async findRepo(workspaceId: string, repoId: string) {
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

  async findAgent(workspaceId: string, agentId: string) {
    const [row] = await this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    return row;
  }

  async findSkill(workspaceId: string, skillId: string) {
    const [row] = await this.db
      .select({ id: t.skills.id, name: t.skills.name, enabled: t.skills.enabled })
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId)));
    return row;
  }

  async agentAttachments(
    workspaceId: string,
    repoId: string,
  ): Promise<{ targetId: string; path: string }[]> {
    return this.db
      .select({ targetId: t.agentContextDocs.agentId, path: t.agentContextDocs.path })
      .from(t.agentContextDocs)
      .where(
        and(
          eq(t.agentContextDocs.workspaceId, workspaceId),
          eq(t.agentContextDocs.repoId, repoId),
        ),
      );
  }

  async skillAttachments(
    workspaceId: string,
    repoId: string,
  ): Promise<{ targetId: string; path: string }[]> {
    return this.db
      .select({ targetId: t.skillContextDocs.skillId, path: t.skillContextDocs.path })
      .from(t.skillContextDocs)
      .where(
        and(
          eq(t.skillContextDocs.workspaceId, workspaceId),
          eq(t.skillContextDocs.repoId, repoId),
        ),
      );
  }

  async agentAttachmentsForAgent(
    workspaceId: string,
    repoId: string,
    agentId: string,
  ): Promise<{ targetId: string; path: string }[]> {
    return this.db
      .select({ targetId: t.agentContextDocs.agentId, path: t.agentContextDocs.path })
      .from(t.agentContextDocs)
      .where(
        and(
          eq(t.agentContextDocs.workspaceId, workspaceId),
          eq(t.agentContextDocs.repoId, repoId),
          eq(t.agentContextDocs.agentId, agentId),
        ),
      );
  }

  /** Enabled skills linked to workspace agents. */
  async effectiveLinks(
    workspaceId: string,
  ): Promise<{ agentId: string; agentName: string; skillId: string; skillName: string }[]> {
    return this.db
      .select({
        agentId: t.agents.id,
        agentName: t.agents.name,
        skillId: t.skills.id,
        skillName: t.skills.name,
      })
      .from(t.agentSkills)
      .innerJoin(
        t.agents,
        and(eq(t.agents.id, t.agentSkills.agentId), eq(t.agents.workspaceId, workspaceId)),
      )
      .innerJoin(
        t.skills,
        and(
          eq(t.skills.id, t.agentSkills.skillId),
          eq(t.skills.workspaceId, workspaceId),
          eq(t.skills.enabled, true),
        ),
      );
  }

  async replaceAgentAttachments(
    workspaceId: string,
    repoId: string,
    agentId: string,
    paths: string[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Serialises concurrent replaces for one agent; without it two inserts can
      // hit the primary key. `no key update` does not block FK checks.
      await tx
        .select({ id: t.agents.id })
        .from(t.agents)
        .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)))
        .for('no key update');
      await tx
        .delete(t.agentContextDocs)
        .where(
          and(
            eq(t.agentContextDocs.workspaceId, workspaceId),
            eq(t.agentContextDocs.repoId, repoId),
            eq(t.agentContextDocs.agentId, agentId),
          ),
        );
      if (paths.length === 0) return;
      await tx
        .insert(t.agentContextDocs)
        .values(paths.map((path) => ({ workspaceId, repoId, agentId, path })));
    });
  }

  async replaceSkillAttachments(
    workspaceId: string,
    repoId: string,
    skillId: string,
    paths: string[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Serialises concurrent replaces for one skill; without it two inserts can
      // hit the primary key. `no key update` does not block FK checks.
      await tx
        .select({ id: t.skills.id })
        .from(t.skills)
        .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId)))
        .for('no key update');
      await tx
        .delete(t.skillContextDocs)
        .where(
          and(
            eq(t.skillContextDocs.workspaceId, workspaceId),
            eq(t.skillContextDocs.repoId, repoId),
            eq(t.skillContextDocs.skillId, skillId),
          ),
        );
      if (paths.length === 0) return;
      await tx
        .insert(t.skillContextDocs)
        .values(paths.map((path) => ({ workspaceId, repoId, skillId, path })));
    });
  }
}
