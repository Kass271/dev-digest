# e2e — Insights

### 2026-11-27 - Seed data has no agent run, so e2e can only ever see "—" for cost
- **Category:** Improvement
- **Where:** `server/src/db/seed.ts:135-147`, `e2e/specs/`
- **Evidence:** The seed inserts a sample review for PR #482 without an `agent_runs` row (`runId` unset), so `cost_usd` is null on the PR list and no run exists in the timeline/trace. Cost is covered only by `server/test/cost.it.test.ts` and client unit tests; e2e was not run (agent-browser not installed locally).
- **Suggestion:** To cover cost end-to-end, seed an `agent_runs` row with `cost_usd` linked via `reviews.run_id`, then add a flow asserting the PR list Cost cell and breakdown modal.

### 2026-11-27 - Follow-up: Seed data has no agent run, so e2e can only ever see "—" for cost
- **Category:** Improvement
- **Refers to:** "2026-11-27 - Seed data has no agent run, so e2e can only ever see "—" for cost"
- **Update:** new evidence
- **Evidence:** Running a real review in the flow instead does not help on its own: seeded `pr_files` lack patches, so the run reviews an empty diff ($0.000; see `server/Insights.md`). The Playwright flow `.claude/skills/feature-demo-pr/flows/run-cost.flow.json` with fixture `fixtures/run-cost.sql` covers all 5 cost screens with a real non-zero cost. Also: the PR list defaults to the "Needs review" filter, so after a run PR #482 disappears until "Reviewed"/"All" is clicked.

### 2026-12-13 - Flows 04 and 05 click the PR row before the list has loaded
- **Category:** Problem
- **Where:** `e2e/specs/04-pr-findings.flow.json`, `e2e/specs/05-pr-diff.flow.json`; also `e2e/node_modules` setup
- **Evidence:** local `e2e:hermetic` with a GitHub token in `~/.devdigest` failed both at "open the PR row" (6/8); flow 02 waits for the title first and passed; adding the same wait to 04 and 05 gave 8/8. Without `npm ci` in `e2e/`, the run stops at `tsx: command not found`.
- **Suggestion:** add `wait --text` for the PR title before the click in 04 and 05, and run `npm ci` in `e2e/` once before the first local run.

### 2026-12-14 - plan-verifier cannot run `scripts/e2e.sh`
- **Category:** Contradiction
- **Where:** `.claude/skills/implement/SKILL.md` §6, `.claude/agents/plan-verifier.md` (read-only Bash hook)
- **Evidence:** §6 gives the whole-change run to plan-verifier only, but the hook blocked `E2E_PG_PORT=5440 ./scripts/e2e.sh`, so V-9 came back PARTIAL until the main session ran it (8/8).
- **Suggestion:** Say in the implement skill that the main session runs e2e, or allow the script in the hook.
