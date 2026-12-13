/* onboarding.ts — Onboarding Tour constants + pure helpers for the tour page. */
import type { OnboardingSectionId } from "@devdigest/shared";
import type { IconName } from "@devdigest/ui";
import { ApiError } from "./api";

/**
 * Client-local mirrors of values in `@devdigest/shared` (only TYPES may be
 * imported from there, see `lib/skills.ts`). Keep in sync;
 * `onboarding.test.ts` asserts they equal the shared values.
 */
export const ONBOARDING_POLL_MS = 3000;
export const ONBOARDING_ESTIMATED_TOKENS = 10000;

/** The five tour sections, in page order. `labelKey` is in the `onboarding` messages. */
export const ONBOARDING_SECTIONS = [
  { id: "architecture_overview", icon: "Boxes", labelKey: "sections.architecture_overview" },
  { id: "critical_paths", icon: "Activity", labelKey: "sections.critical_paths" },
  { id: "how_to_run", icon: "Command", labelKey: "sections.how_to_run" },
  { id: "guided_reading", icon: "ListChecks", labelKey: "sections.guided_reading" },
  { id: "first_tasks", icon: "Target", labelKey: "sections.first_tasks" },
] as const satisfies readonly { id: OnboardingSectionId; icon: IconName; labelKey: string }[];

export type OnboardingErrorKey =
  | "errors.notFound"
  | "errors.notIndexed"
  | "errors.rateLimited"
  | "errors.generationFailed"
  | "errors.missingKey"
  | "loadError.title";

/**
 * Message key for a failed load or generation. Null means "show no banner": a
 * generation is already running, and the page follows it instead.
 */
export function onboardingErrorKey(err: unknown): OnboardingErrorKey | null {
  if (!(err instanceof ApiError)) return "loadError.title";
  if (err.status === 404) return "errors.notFound";
  if (err.status === 409 && err.code === "repo_not_indexed") return "errors.notIndexed";
  if (err.status === 409 && err.code === "onboarding_in_progress") return null;
  if (err.status === 429) return "errors.rateLimited";
  if (err.status === 502) return "errors.generationFailed";
  if (err.status === 500 && err.code === "config_error") return "errors.missingKey";
  return "loadError.title";
}
