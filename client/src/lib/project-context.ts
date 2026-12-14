/* project-context.ts — Project Context constants + pure helpers shared by the
   Context tabs, the Project Context page and the trace drawer. */

/**
 * Client-local mirror of `PROJECT_CONTEXT_LIMITS` from `@devdigest/shared`
 * (only TYPES may be imported from there, see `lib/skills.ts`). Keep in sync;
 * `project-context.test.ts` asserts it equals the shared value.
 */
export const PROJECT_CONTEXT_LIMITS = {
  MAX_CONTEXT_CHARS_PER_CALL: 60_000,
  MAX_LISTED_DOCUMENTS: 5_000,
} as const;

/** Token estimate of one document from its length (UI only; the trace uses the server tokenizer). */
export function estimateDocTokens(chars: number): number {
  return Math.ceil(chars / 4);
}

const NUMBER_FORMAT = new Intl.NumberFormat("en-US");

/** en-US digit grouping, for the `{tokens}` / `{chars}` / `{max}` message arguments. */
export function fmt(n: number): string {
  return NUMBER_FORMAT.format(n);
}
