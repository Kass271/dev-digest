export interface ReviewRun {
  headSha: string;
  finishedAt: string | null;
}

export function isReviewStale(review: ReviewRun, prHeadSha: string, maxAgeDays = 7): boolean {
  if (review.finishedAt === null) return true;
  if (review.headSha !== prHeadSha) return true;
  const ageMs = Date.now() - new Date(review.finishedAt).getTime();
  return ageMs > maxAgeDays * 24 * 60 * 60 * 1000;
}
