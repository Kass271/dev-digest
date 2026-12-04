import { ApiError } from "@/lib/api";

/** Server code for "the repo has no clone / isn't indexed" (POST …/conventions/extract → 409). */
const REPO_NOT_INDEXED = "repo_not_indexed";

export function isRepoNotIndexed(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.code === REPO_NOT_INDEXED;
}

/** Short repo label for the heading: "acme/payments-api" → "payments-api". */
export function shortRepoName(fullName: string): string {
  return fullName.split("/").pop() || fullName;
}
