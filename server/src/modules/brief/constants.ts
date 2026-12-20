import { z } from 'zod';
import { Risk } from '@devdigest/shared';

/**
 * What the one LLM call returns. Deliberately lenient (no length limits,
 * `clampBrief` cuts and drops): every field is required, as strict JSON-schema
 * mode demands.
 */
export const BriefModelOutput = z.object({
  summary: z.string(),
  risks: z.array(Risk),
  review_focus: z.array(z.object({ file: z.string(), line: z.number().int(), reason: z.string() })),
});
export type BriefModelOutput = z.infer<typeof BriefModelOutput>;

export const SCHEMA_NAME = 'pr_brief';

/** Cap on the linked-issue fetch, GitHub retries included. */
export const ISSUE_FETCH_TIMEOUT_MS = 10_000;

export const SYSTEM_TEMPLATE = 'brief.system.md';

/** Section names of the `prompt.assembled` record. */
export const PROMPT_SECTIONS = {
  system: 'system',
  pr: 'pr',
  linkedIssue: 'linked_issue',
  intent: 'intent',
  blast: 'blast',
  diffStats: 'diff_stats',
  specs: 'specs',
} as const;

export const KIND_SUGGESTIONS = [
  'security',
  'db_migration',
  'breaking_api',
  'perf',
  'deps',
  'config',
  'other',
] as const;
