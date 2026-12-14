/**
 * The issue a PR description refers to: its first `#N` (`closes #N` included).
 * One rule for the GitHub adapter and the PR brief. Pure and linear.
 */

/** GitHub's own cap on a PR body; nothing past it is read. */
const SEARCH_MAX_CHARS = 65_536;
const ISSUE_REF = /#(\d+)/;
/** A longer run of digits is no issue number; it is never cut down to one. */
const NUMBER_MAX_DIGITS = 9;

export function linkedIssueNumber(body: string | null | undefined): number | null {
  const digits = ISSUE_REF.exec((body ?? '').slice(0, SEARCH_MAX_CHARS))?.[1];
  if (!digits || digits.length > NUMBER_MAX_DIGITS) return null;
  return Number(digits) || null;
}
