# Spec: PR list findings summary (server)

Status: implemented (tutor review of PR #1, 2026-12-03). Client side: [`client/Specs/pr-findings.md`](../../client/Specs/pr-findings.md).

## Goal
The Pull Requests list shows, per PR, the findings of its **latest review** grouped by severity
(`N CRITICAL · N WARNING · N SUGGESTION`) and a hover tooltip "N findings in this run" that lists
them, so a user can triage without opening the PR.

## Contract (`@devdigest/shared` `contracts/platform.ts`, both copies)
| Field on `PrMeta` | Type | Meaning |
|---|---|---|
| `findings` | `{ CRITICAL, WARNING, SUGGESTION }` \| null | non-dismissed findings of the latest `reviews` row (`kind='review'`); `null` = never reviewed |
| `latest_findings` | `PrFindingPreview[]` \| null | at most `PR_LIST_FINDINGS_PREVIEW` (10) of them, most severe first, then by confidence |
| `cost_usd`, `cost_unknown_runs` | see [`run-cost.md`](run-cost.md) rev 2 | total of successful runs |

`PrFindingPreview = { severity, title, file, start_line, category?, confidence? }`: only what the
tooltip renders. No rationale or suggestion text is sent on the list (it can be long).

## Rules
- **Latest review** = newest `reviews` row with `kind='review'` for the PR. The same rule the Score column uses, so score and findings always describe the same review.
- **Dismissed findings are excluded** from counts and previews, matching what the PR page lists by default.
- Counts are computed from **all** non-dismissed findings; the preview list is capped. The client shows "+N more" as the difference.
- Workspace-scoped: `reviews.workspace_id` and `agent_runs.workspace_id` are filtered; findings are reached only through those review ids.

## Implementation
`GET /repos/:id/pulls` → `ReviewService.prListSummaries(workspaceId, prIds)` → `reviews/repository/review.repo.ts prListSummaries`:
1. latest review per PR (one `IN` query, newest first, first seen wins),
2. cost totals (one `GROUP BY pr_id` query),
3. findings of those latest reviews (one `IN` query), grouped and sorted in JS.

Three queries for the whole page, independent of the number of PRs (no N+1).

## Tests
`server/test/cost.it.test.ts` (Testcontainers):
- an older review's findings are ignored, a dismissed finding is ignored → `{ CRITICAL: 1, WARNING: 2, SUGGESTION: 1 }`, and the CRITICAL comes first in `latest_findings`.
- a PR with no reviews → `findings: null`, `latest_findings: null`.

## Out of scope
- Findings from summary-kind reviews, and findings across all agents of a multi-agent review. The run grouping does not exist yet; see `server/Insights.md` "no record groups a multi-agent review".
