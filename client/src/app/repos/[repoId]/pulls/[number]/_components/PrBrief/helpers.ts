import type { ReviewRecord, Verdict } from "@devdigest/shared";
import { countBlockers, latestReview } from "../../helpers";

export interface HeaderReview {
  verdict: Verdict;
  score: number | null;
  findingsCount: number;
  blockers: number;
}

/** Verdict data of the newest review run, counted as the Agent runs tab does.
 *  Null when there is no review or it has no verdict. */
export function headerReview(reviews: ReviewRecord[] | undefined): HeaderReview | null {
  const review = latestReview(reviews);
  if (!review?.verdict) return null;
  return {
    verdict: review.verdict,
    score: review.score,
    findingsCount: review.findings.length,
    blockers: countBlockers(review.findings),
  };
}
