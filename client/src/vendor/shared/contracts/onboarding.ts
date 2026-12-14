import { z } from 'zod';
import { Provider } from './knowledge.js';

/**
 * Onboarding Tour: a generated, typed guide to one repository
 * (spec docs/specs/2026-12-13-onboarding-tour.md §9.1, §9.3).
 */

export const ONBOARDING_LIMITS = {
  READING_PATH_SIZE: 6,
  CRITICAL_FILES_MAX: 6,
  RANKED_PATHS_CONTEXT: 40,
  PATH_MAX_CHARS: 300,
  README_MAX_CHARS: 6_000,
  /** Root-level files only, in priority order. */
  MANIFEST_ALLOWLIST: [
    'package.json',
    'pyproject.toml',
    'go.mod',
    'Cargo.toml',
    'pom.xml',
    'build.gradle',
    'build.gradle.kts',
    'Makefile',
    'docker-compose.yml',
    'compose.yaml',
  ],
  MAX_MANIFESTS: 3,
  MANIFEST_MAX_CHARS: 2_000,
  REPO_MAP_MAX_CHARS: 6_000,
  /** Sum of all untrusted inputs of one generation. */
  UNTRUSTED_MAX_CHARS: 24_000,
  OUTPUT_MAX_TOKENS: 3_000,
  ESTIMATED_TOKENS: 10_000,
  ARCH_BODY_MAX_CHARS: 4_000,
  DIAGRAM_MAX_CHARS: 3_000,
  FILE_NOTE_MAX_CHARS: 200,
  MAX_RUN_STEPS: 8,
  RUN_STEP_MAX_CHARS: 200,
  MAX_FIRST_TASKS: 3,
  TASK_TITLE_MAX_CHARS: 120,
  LLM_TIMEOUT_MS: 120_000,
  GENERATING_GRACE_MS: 30_000,
  POLL_MS: 3_000,
  /** Generate requests per client (IP address) per minute. */
  GENERATE_RATE_LIMIT: 5,
} as const;

export const ONBOARDING_SECTION_IDS = [
  'architecture_overview',
  'critical_paths',
  'how_to_run',
  'guided_reading',
  'first_tasks',
] as const;
export type OnboardingSectionId = (typeof ONBOARDING_SECTION_IDS)[number];

export const OnboardingComplexity = z.enum(['low', 'medium', 'high']);
export type OnboardingComplexity = z.infer<typeof OnboardingComplexity>;

const path = z.string().max(ONBOARDING_LIMITS.PATH_MAX_CHARS);
const fileNote = z.string().max(ONBOARDING_LIMITS.FILE_NOTE_MAX_CHARS).nullable();

export const OnboardingTour = z.object({
  repo_id: z.string(),
  /** ISO 8601. */
  generated_at: z.string(),
  /** Null when unknown at generation time. */
  files_indexed: z.number().int().min(0).nullable(),
  provider: Provider,
  model: z.string(),
  /** Indexed SHA read at the start of the generation; null when unknown. */
  indexed_sha: z.string().nullable(),
  architecture_overview: z.object({
    body: z.string().max(ONBOARDING_LIMITS.ARCH_BODY_MAX_CHARS), // markdown
    diagram: z.string().max(ONBOARDING_LIMITS.DIAGRAM_MAX_CHARS).nullable(), // mermaid
  }),
  critical_paths: z.object({
    files: z
      .array(z.object({ path, note: fileNote }))
      .max(ONBOARDING_LIMITS.CRITICAL_FILES_MAX),
  }),
  how_to_run: z.object({
    steps: z
      .array(z.string().max(ONBOARDING_LIMITS.RUN_STEP_MAX_CHARS))
      .max(ONBOARDING_LIMITS.MAX_RUN_STEPS),
  }),
  guided_reading: z.object({
    files: z
      .array(z.object({ path, why: fileNote, rank_percentile: z.number().min(0).max(100) }))
      .max(ONBOARDING_LIMITS.READING_PATH_SIZE),
  }),
  first_tasks: z.object({
    tasks: z
      .array(
        z.object({
          title: z.string().max(ONBOARDING_LIMITS.TASK_TITLE_MAX_CHARS),
          scope: path.nullable(),
          complexity: OnboardingComplexity,
        }),
      )
      .max(ONBOARDING_LIMITS.MAX_FIRST_TASKS),
  }),
});
export type OnboardingTour = z.infer<typeof OnboardingTour>;

export const OnboardingTourResponse = z.object({
  /** Null when none is stored or the stored one is unreadable. */
  tour: OnboardingTour.nullable(),
  generating: z.boolean(),
  /** False when there is no tour or either indexed SHA is unknown. */
  index_changed: z.boolean(),
});
export type OnboardingTourResponse = z.infer<typeof OnboardingTourResponse>;
