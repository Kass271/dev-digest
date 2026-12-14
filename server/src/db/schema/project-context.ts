import { pgTable, uuid, text, primaryKey, index, uniqueIndex, integer } from 'drizzle-orm/pg-core';
import { now } from './_shared';
import { workspaces } from './core';
import { repos } from './repos';
import { agents } from './agents';
import { skills } from './skills';

// ============================================================ Project context
// Documents attached to an agent or a skill, per repository. Only the path is
// stored; the text is read from the clone at run time.

export const agentContextDocs = pgTable(
  'agent_context_docs',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    // The user's order within one (repository, target), 0 first.
    position: integer('position').notNull(),
    createdAt: now(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.repoId, t.agentId, t.path] }),
    wsRepoIdx: index('agent_context_docs_ws_repo_idx').on(t.workspaceId, t.repoId),
    agentIdx: index('agent_context_docs_agent_idx').on(t.agentId),
    positionIdx: uniqueIndex('agent_context_docs_position_idx').on(
      t.repoId,
      t.agentId,
      t.position,
    ),
  }),
);

export const skillContextDocs = pgTable(
  'skill_context_docs',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    // The user's order within one (repository, target), 0 first.
    position: integer('position').notNull(),
    createdAt: now(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.repoId, t.skillId, t.path] }),
    wsRepoIdx: index('skill_context_docs_ws_repo_idx').on(t.workspaceId, t.repoId),
    skillIdx: index('skill_context_docs_skill_idx').on(t.skillId),
    positionIdx: uniqueIndex('skill_context_docs_position_idx').on(
      t.repoId,
      t.skillId,
      t.position,
    ),
  }),
);
