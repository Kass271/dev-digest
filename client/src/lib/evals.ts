/* evals.ts — client-local mirror of `EVAL_LIMITS` from `@devdigest/shared`.
   The client may import only TYPES from the vendored shared package (a runtime
   value pulls `vendor/shared/index.ts` into the webpack bundle — see
   `lib/skills.ts`). Keep in sync; `evals.test.ts` asserts equality. */
export const EVAL_LIMITS_MIRROR = {
  nameMin: 1,
  nameMax: 80,
  diffMaxChars: 100_000,
  expectationsMax: 20,
  prTitleMax: 300,
  prDescriptionMax: 10_000,
  casesPerAgentMax: 50,
  runningRunsPerAgent: 1,
  runStartsPerMinute: 10,
  trialsPerCase: 1,
  recentRunsAll: 20,
  sparklineRuns: 10,
  rangeDays: [7, 30, 90],
  rangeDaysDefault: 30,
  alertDropThreshold: 0.02,
  pollIntervalMs: 2000,
} as const;
