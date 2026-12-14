import type { FindingRecord, ReviewRecord } from "@devdigest/shared";

/** Newest `kind === "review"` record (API returns newest first) — same rule as the server. */
export function latestReview(reviews: ReviewRecord[] | undefined): ReviewRecord | undefined {
  return reviews?.find((r) => r.kind === "review");
}

/** Blockers of a review run: CRITICAL findings that are not dismissed. */
export function countBlockers(findings: FindingRecord[]): number {
  return findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length;
}
