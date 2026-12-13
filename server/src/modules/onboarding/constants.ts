import { z } from 'zod';
import { OnboardingComplexity } from '@devdigest/shared';

/** Root file names accepted as the README, compared lower-case. */
export const README_NAMES: readonly string[] = ['readme.md', 'readme'];

export const NARRATIVE_SCHEMA_NAME = 'OnboardingNarrative';

/** Section names of the `prompt.assembled` record (spec §9.5). */
export const PROMPT_SECTIONS = {
  system: 'system',
  readme: 'readme',
  manifest: (name: string) => `manifest:${name}`,
  repoMap: 'repo_map',
  rankedPaths: 'ranked_paths',
  readingPath: 'reading_path',
  criticalFiles: 'critical_files',
} as const;

/**
 * What the one LLM call returns. Deliberately lenient (no max limits, the
 * helpers cut and drop): every field is required, absent values are `null` and
 * there are arrays instead of maps, as strict JSON-schema mode demands.
 */
export const OnboardingNarrative = z.object({
  architecture: z.object({ body: z.string(), diagram: z.string().nullable() }),
  critical_notes: z.array(z.object({ path: z.string(), note: z.string() })),
  reading_why: z.array(z.object({ path: z.string(), why: z.string() })),
  run_steps: z.array(z.string()),
  first_tasks: z.array(
    z.object({
      title: z.string(),
      scope: z.string().nullable(),
      complexity: OnboardingComplexity,
    }),
  ),
});
export type OnboardingNarrative = z.infer<typeof OnboardingNarrative>;
