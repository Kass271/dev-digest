/* Pure helpers for the Project Context page. */
import type { ProjectDocument } from "@devdigest/shared";
import { estimateDocTokens } from "@/lib/project-context";

export const shortSha = (sha: string | null | undefined): string => sha?.slice(0, 7) ?? "";

/** Estimate over the summed characters; unreadable documents add nothing. */
export function totalTokens(docs: readonly ProjectDocument[]): number {
  return estimateDocTokens(docs.reduce((sum, d) => sum + (d.chars ?? 0), 0));
}

/** The index time to show, or null. A repository that was never indexed
    reports the epoch as `updatedAt`. */
export function indexedAt(updatedAt: string | null | undefined): Date | null {
  if (!updatedAt) return null;
  const date = new Date(updatedAt);
  return date.getTime() > 0 ? date : null;
}
