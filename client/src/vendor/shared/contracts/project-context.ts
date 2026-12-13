import { z } from 'zod';

/**
 * Project context: Markdown documents tracked in a repository, attached to
 * agents and skills, and sent with a review run.
 */

export const PROJECT_CONTEXT_LIMITS = {
  /** All project-context documents of one agent run together, per model call. */
  MAX_CONTEXT_CHARS_PER_CALL: 60_000,
  MAX_LISTED_DOCUMENTS: 5_000,
} as const;

export const DocumentSourceLabel = z.enum(['specs', 'docs', 'insights']);
export type DocumentSourceLabel = z.infer<typeof DocumentSourceLabel>;

export const ProjectDocument = z.object({
  path: z.string(),
  /** null = too large or unreadable. */
  chars: z.number().int().nonnegative().nullable(),
  source: DocumentSourceLabel.nullable(),
  used_by_agents: z.number().int().nonnegative(),
});
export type ProjectDocument = z.infer<typeof ProjectDocument>;

export const ProjectDocumentList = z.object({
  commit_sha: z.string(),
  truncated: z.boolean(),
  documents: z.array(ProjectDocument),
});
export type ProjectDocumentList = z.infer<typeof ProjectDocumentList>;

export const ProjectDocumentContent = z.object({
  path: z.string(),
  commit_sha: z.string(),
  chars: z.number().int().nonnegative(),
  text: z.string(),
});
export type ProjectDocumentContent = z.infer<typeof ProjectDocumentContent>;

export const AgentContextRow = z.object({
  agent_id: z.string(),
  paths: z.array(z.string()),
  missing_paths: z.array(z.string()),
  effective_chars: z.number().int().nonnegative(),
  effective_count: z.number().int().nonnegative(),
});
export type AgentContextRow = z.infer<typeof AgentContextRow>;

export const SkillContextRow = z.object({
  skill_id: z.string(),
  paths: z.array(z.string()),
  missing_paths: z.array(z.string()),
  chars: z.number().int().nonnegative(),
});
export type SkillContextRow = z.infer<typeof SkillContextRow>;

export const ProjectContextAttachments = z.object({
  /** null = the repository has no clone. */
  commit_sha: z.string().nullable(),
  agents: z.array(AgentContextRow),
  skills: z.array(SkillContextRow),
});
export type ProjectContextAttachments = z.infer<typeof ProjectContextAttachments>;

export const SaveContextAttachments = z.object({
  paths: z.array(z.string().min(1).max(1024)).max(5000),
});
export type SaveContextAttachments = z.infer<typeof SaveContextAttachments>;

/** `details` of a `422 context_budget_exceeded` error. */
export const ContextBudgetExceeded = z.object({
  /** null = the target's own set is over the limit. */
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  chars: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
});
export type ContextBudgetExceeded = z.infer<typeof ContextBudgetExceeded>;

/** What one run sent and skipped; stored in `RunTrace.project_context`. */
export const ProjectContextTrace = z.object({
  commit_sha: z.string().nullable(),
  budget_chars: z.number().int().nonnegative(),
  included: z.array(
    z.object({
      path: z.string(),
      chars: z.number().int().nonnegative(),
      tokens: z.number().int().nonnegative(),
      via_agent: z.boolean(),
      via_skills: z.array(z.string()),
      sent_text: z.string(),
    }),
  ),
  skipped: z.array(
    z.object({
      path: z.string(),
      reason: z.enum(['missing', 'not_cloned', 'empty', 'over_budget']),
    }),
  ),
});
export type ProjectContextTrace = z.infer<typeof ProjectContextTrace>;
