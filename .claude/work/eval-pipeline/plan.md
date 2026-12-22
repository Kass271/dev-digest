# Development Plan: Eval Pipeline — regression set for review agents
Execution mode: Multi-Agent · Sources: `specs/eval-pipeline.md` revision 2 (status approved, D-1..D-11)

## Acceptance criteria
The AC, V and NFR text below is copied verbatim from the spec. FR and EC text is not repeated: agents read it in spec §6 and §12. Every FR, EC and NFR ID is mapped in the Spec coverage map, and FR-067..FR-069 are copied because no AC tests them.

- AC-1 Given a must_find `src/config.ts` 12–12 and a grounded finding `src/config.ts` 10–14, When the case is scored, Then the expectation is matched, recall = 1.0 and the case passes
- AC-2 Given a must_find `src/config.ts` 12–12, When the only finding is `src/config.ts` 20–22 (or `src/other.ts` 12–12), Then recall = 0 and the case fails
- AC-3 Given case A (must_find `a.ts` 5–5, finding `a.ts` 5–5) and case B (must_not_flag `b.ts` 3–4, finding `b.ts` 4–4), When the run is scored, Then precision = 0.5 and case B fails; without B's finding precision = 1.0 and B passes
- AC-4 Given a no-findings case, When the agent returns 1 grounded finding, Then the case fails and the finding counts as a false positive; When it returns 0, Then the case passes
- AC-5 Given a stub LLM that counts calls and an 8-case snapshot, When the run executes and scores, Then the stub saw exactly 8 review calls (single-pass) and scoring alone, called on stored outputs, makes 0 calls
- AC-6 Given a run whose cases have no must_find, no labelled findings and no findings at all, When scored, Then recall, precision and citation accuracy are `null`, invalid citations = 0
- AC-7 Given a case where the engine produced 4 findings and dropped 1 by grounding, When scored, Then citation accuracy = 0.75 and invalid citations = 1
- AC-8 Given finding `a.ts` 5–10 and must_find `a.ts` 5–5 and 9–9, Then both are matched; Given two findings on must_find `a.ts` 5–5, Then it is matched once and both are TP; Given a finding hitting must_find and must_not_flag on `a.ts` 5–5, Then it is FP and the case fails
- AC-9 Given must_find `src/a.ts` 3–3, When the finding cites `./src/a.ts` or `b/src/a.ts`, Then it matches; When it cites `src/A.ts`, Then it does not
- AC-10 Given an agent with cases c1 (must_find `x.ts` 2–2) and c2, and a run started with a stub LLM that waits until released, When c1's expectation is changed to `x.ts` 9–9 and c2 is deleted after start and the stub is released, Then the run's results score c1 against 2–2, include c2 under its snapshot name, and the run's dataset version equals the one returned at start
- AC-11 Given two snapshots with identical case content in different order, Then their dataset versions are equal and match `^ds-[0-9a-f]{8}$`; When one diff line changes, Then the versions differ
- AC-12 Given the server and client vendored shared copies, When the eval contract definitions (§9.1 types) are compared — by whole file if they live in a dedicated file, otherwise by definition — Then they are textually identical
- AC-13 Given the seeded Security Reviewer (version 3, model `m1`) with 8 cases and a mock LLM, When `POST /agents/:id/eval-runs` with no body, Then 202 with `status: running`, `scope: all`, `cases_total: 8`; and polling `GET /eval-runs/:id` reaches `completed` with `agent_version: 3`, `model: m1`, a `dataset_version`, `cases_done: 8`, metrics, and a config snapshot containing the system prompt
- AC-14 Given a running run for agent A, When another run of A is requested, Then 409 `eval_run_in_progress`; Given agent B with 0 cases, Then 422 `no_eval_cases`; Given a `case_ids` entry of another agent, Then 404
- AC-15 Given agent A with case "stripe-key-leak", When creating "Stripe-Key-Leak" → 409 `duplicate_case_name`; diff "hello" → 422 `invalid_diff`; expectation file `nope.ts` → 422 `expectation_file_not_in_diff`; must_find on a line outside the hunks → 422 `expectation_outside_diff`; must_not_flag outside the hunks → 201; `owner_kind: skill` → 422 `unsupported_owner_kind`; end_line < start_line → 422 `invalid_line_range`; a 100 001-char diff → 422 `diff_too_large`; 21 expectations → 422 `too_many_expectations`; a 51st case → 422 `too_many_cases`; name `"   "` → 422 `name_required`; a payload without `name`, with `expected_output: "x"` or with `start_line: 1.5` → 422 `validation_error`
- AC-16 Given case c1 passed in the latest full run with 1 grounded finding and case c2 never run, When `GET /agents/:id/eval-cases`, Then c1 has `status: passed, got: 1` and c2 `status: never_run, got: null`
- AC-17 Given workspaces W1 and W2, When W2 calls IF-1..IF-8 with W1's agent, case, finding or run ids, Then every call returns 404 and W1's data is unchanged
- AC-18 Given an accepted finding `src/config.ts` 12–12, CRITICAL, security, "Hardcoded Stripe secret key", by Security Reviewer, on a PR whose stored patch covers `src/config.ts`, When `POST /findings/:id/eval-case-draft`, Then 200 with `owner_id` = Security Reviewer, `name: hardcoded-stripe-secret-key`, one expectation `{kind: must_find, file: src/config.ts, start_line: 12, end_line: 12, severity: CRITICAL, category: security}`, `input_diff` containing `+++ b/src/config.ts`, and the agent's case count unchanged
- AC-19 Given a dismissed finding, Then the draft expectation is `must_not_flag`; an untriaged finding → 409 `finding_not_triaged`; a finding whose agent was deleted → 409 `agent_missing`; a finding whose file has no patch and no clone → 200 with `input_diff: ""` and `warnings: ["diff_unavailable"]`; a second draft from the same finding after the first was saved → name `hardcoded-stripe-secret-key-2`
- AC-20 Given an expanded FindingCard, When the finding is accepted, Then "Turn into eval case" is enabled and clicking it calls the draft request once; When the finding is untriaged, Then it is disabled and shows "Accept or dismiss the finding first"
- AC-21 Given the Case Editor opened from a must_not_flag draft, Then Save is disabled; When the user ticks "Confirm: this location must not be flagged" and presses Save, Then one create request is sent with the draft's fields and nothing was sent before
- AC-22 Given the Case Editor, When Expected output is `[{` Then the badge reads "invalid JSON" and Save is disabled; When it is `[{"kind":"must_find","start_line":3}]` Then the badge reads "Expectation 1: file is required"; When "+ Finding skeleton" is pressed Then one skeleton object is appended; Given a diff adding 1 line to `src/config.ts`, Then the Files tab lists "src/config.ts +1 −0"; Given "New eval case", Then the editor opens empty with one must_find skeleton
- AC-23 Given a saved case with "Run on save" on, When Save succeeds, Then one run request with `case_ids: [id]` is sent; When the draft has unsaved changes, Then "Run case" is disabled
- AC-24 Given edits in the Diff tab, When the user switches to PR meta and back, Then the edits remain; When Cancel is pressed, Then "Discard unsaved changes?" appears and the modal stays open until confirmed
- AC-25 Given a full run r1 and then a single-case run r2 of case c1, When `GET /agents/:id/eval-dashboard`, Then `recent_runs` and `trend` contain r1 only, and `GET /agents/:id/eval-cases` shows c1's status from r2
- AC-26 Given 5 cases (passed, passed, failed, no-findings passed, never run) and a latest full run with recall 0.82 (prev 0.78), precision 0.91 (prev 0.93), citation 0.95 (prev 0.94) with 1 invalid citation, 3/5 passed, When the Evals tab renders, Then it shows "3 / 5 passing", cards "82% ▲4pt", "91% ▼2pt", "95% ▲1pt" with "1 invalid citation", rows "expected 1 finding, got 1", "never run", chip "empty []" and "CRITICAL · security", a history table, and "View full dashboard →"; given the same data with `delta` all null (dataset changed), Then the cards show "82%", "91%", "95%" with no ▲/▼ delta; with 0 cases it shows the empty state and Run all evals disabled
- AC-27 Given the Evals tab, When "Run all evals" is pressed and the run summary reports `running, cases_done: 3, cases_total: 8`, Then the button is disabled and reads "Running 3/8"; When the summary becomes `completed`, Then the case list and metrics are refetched
- AC-28 Given case c1 used by run r1, When c1 is deleted, Then `GET /eval-runs/r1` still lists c1's result with its snapshot name and `case_deleted: true`, and c1's expectations as at r1's start
- AC-29 Given a case row, When Delete is pressed, Then a confirmation appears; When confirmed, Then one delete request is sent and the row disappears
- AC-30 Given an eval run stored as `running`, When the app boots, Then the run is `failed` with error `interrupted`
- AC-31 Given 3 cases and a stub LLM that throws for case 2, When the run executes, Then case 2 is `error` `llm_error`, `cases_errored: 1`, metrics use cases 1 and 3, run `completed` and the process is still serving; Given a stub throwing for every case (or no provider key), Then the run is `failed` (`llm_error` / `llm_unavailable`); Given invalid output after retries, Then `invalid_output`
- AC-32 Given overview data with 2 agents (Security Reviewer, `gpt-4.1`, latest v7 2026-05-29 09:14, 17/20, recall 0.82) and 25 full runs, When `/eval` renders, Then the sidebar shows "Eval Dashboard" active, the card reads "Last run v7 · 2026-05-29 09:14 · 17/20 pass" with "82%", and the recent-runs table has 20 rows
- AC-33 Given no agent with cases or runs, When `/eval` renders, Then it shows "No eval cases yet — open an agent's Evals tab to add one"
- AC-34 Given agents A (2 cases), B (0 cases), C (running run), When `POST /evals/run-all`, Then 202 with `started` = [A's run] and `skipped` = [{B, no_eval_cases}, {C, eval_run_in_progress}]
- AC-35 Given full runs v6 (precision 0.93, ds-aaaa0001) and v7 (precision 0.91, recall up, same dataset) within 30 days and one run 40 days old, When `GET /agents/:id/eval-dashboard?days=30`, Then the old run is absent, `trend` is chronological, and `alert = {kind: regression, agent_version: 7, previous_version: 6, metrics: [{precision, −0.02}, …]}` and `delta.precision = −0.02`; Given v7 on ds-bbbb0002, Then `alert.kind = dataset_changed` and `delta` = {recall: null, precision: null, citation_accuracy: null}; Given runs v5 (ds-a, precision 0.95), v6 (ds-b), v7 (ds-a, precision 0.91), Then v7 is compared with v6 only: `alert.kind = dataset_changed`, no regression alert against v5
- AC-36 Given that dashboard data, When `/eval/<agentId>` renders, Then the banner reads "Precision dipped 2 pts on v7 — recall and citation both up", the range selector shows "30 days", "Run eval" is present, and with no runs in range it reads "No runs in the last 30 days"
- AC-37 Given 5 runs in RECENT RUNS, When two checkboxes are checked, Then "Compare" is enabled and the other three are disabled; each checkbox has the accessible name "Select run v7, 2026-05-29 09:14" (etc.)
- AC-38 Given run v6 (0.78 / 0.93 / 0.94, 2 invalid citations, $0.21, prompt without "Flag unused imports as suggestions.") and v7 (0.82 / 0.91 / 0.95, 1 invalid citation, $0.23, prompt with it), When Compare opens, Then the title is "Compare runs · v6 → v7", cards show "78% → 82% ▲4pt", "93% → 91% ▼2pt", "94% → 95% ▲1pt", "0.21 → 0.23 ▲0.02", "2 → 1" invalid citations, the prompt diff marks that line as added, and case flips are listed; with identical prompts it shows "System prompt unchanged"; with different dataset versions it shows the FR-049 warning; prompt text `<b>x</b>` renders as text
- AC-39 Given 3 trend points (v5 ds-a, v6 ds-a, v7 ds-b), When the chart renders, Then 3 points per series are drawn with a line break between v6 and v7 and the text "These runs used 2 different case sets — compare points only within one set"; When point v7 is focused, Then the tooltip shows "v7 · gpt-4.1 · ds-b… · $0.23 · 20 trials" and the three values; with 0 points it shows the empty text and with 1 point a single dot
- AC-40 Given an empty database, When the seed runs twice, Then the Security Reviewer has the same N ≥ 8 cases (≥ 5 with a must_find, ≥ 2 with a must_not_flag, ≥ 1 with no expectations), no duplicate names, and every case passes FR-002/FR-003 validation
- AC-41 Given agents A and B with cases and runs, When A is deleted, Then A's cases and runs return 404 and B's are unchanged
- AC-42 Given a case diff line `+<img src=x onerror=alert(1)>` and PR title `<script>x</script>`, When the Case Editor (Diff and PR meta tabs) renders, Then the text is visible verbatim and no `img` or `script` element exists
- AC-43 Given the pre-push gate script and JSON inputs for Bash `git status`, Bash `pnpm test`, and a `Read` tool call, When each is piped to it, Then it exits 0 within 1 s and starts no check
- AC-44 Given a case diff containing the marker `EVAL_LOG_MARKER_42` and a system prompt containing `PROMPT_MARKER_42`, When a run executes with captured logs, Then neither marker appears in any log line, and "run started", "case finished" and "run finished" records are present
- AC-45 Given a stub LLM that returns the finding `src/config.ts` 12–12 only when the system prompt contains "hardcoded secrets", and one must_find case at that location, When a run executes with prompt "Look for hardcoded secrets." and then, after changing the agent's prompt to "Only comment on naming.", a second run executes, Then run 1 recall = 1.0, run 2 recall = 0.0, and their config snapshots carry the two prompts
- AC-46 Given a run whose case 1 cost is $0.01 and case 2 cost is unknown, When it completes, Then `cost_usd` is `null` and the UI shows "—"
- AC-47 Given agent version 4 with linked skill `secret-leakage-gate` v1, a full run, then the skill body edited to v2 without an agent version change and a second run, When both details are fetched and compared, Then the snapshots list v1 and v2 and the compare modal shows "Skills: secret-leakage-gate v1 → v2"
- FR-067 THE `eval:repeat` command SHALL accept up to 5 trials per run (today capped at 2, `evals/src/repeat.ts:75`), so FR-064's ≥ 3-trial series is possible.
- FR-068 THE new unit-testing eval cases SHALL use a pass threshold of 0.8, while the two existing cases keep 1.0, because the skills CI job is blocking and one flaky judged run must not block the PR.
- FR-069 THE server-unit CI workflow SHALL also run when `client/src/vendor/shared/**`, the pre-push gate script (`.claude/hooks/pre-push-gate.py` or its final path) or `specs/eval-pipeline.md` change, because `verify:l06` tests read them.
- NFR-001 Every eval read and write is scoped to the caller's workspace · 0 rows of another workspace; foreign ids → 404 · verified by AC-17
- NFR-002 Case diffs, PR meta and finding text are untrusted: they reach the engine only through its delimited diff / description slots and are rendered as plain text, never HTML · 0 HTML elements created from case content · AC-42; inspection of engine inputs per FR-021
- NFR-003 Eval logs carry ids, counts, status, model, cost and durations only — never diff, prompt, PR meta or finding text · 0 occurrences of a marker string from the case diff or prompt in captured logs · AC-44
- NFR-004 Scoring adds no LLM call; a run makes exactly one engine review per trial · LLM calls in scoring = 0; engine reviews per run = trials · AC-5, V-14
- NFR-005 Eval read endpoints stay responsive · p95 ≤ 300 ms for IF-1, IF-7, IF-8, IF-9 with 50 cases and 200 runs of 50 results each · V-1
- NFR-006 Inputs and lists are bounded · the limits in §9.3 · AC-15, AC-32 (20 recent runs)
- NFR-007 A failing case or a crashed server never leaves a run `running` forever or crashes the process · 0 runs `running` after boot; process stays up when a case throws · AC-30, AC-31
- NFR-008 New UI is keyboard-operable and labelled: run checkboxes named "Select run vN, <date time>", icon buttons named ("Run case stripe-key-leak", "Edit …", "Delete …"), modals trap focus and close on Esc, pass/fail uses icon + text not colour alone, the trend chart has a text summary · every interactive element reachable by Tab and has an accessible name · AC-37, V-11
- NFR-009 All new copy in `client/messages/en`; percentages, dates and costs formatted by locale helpers; cost uses the existing cost format · 0 hard-coded user-facing strings in new client code · V-12
- NFR-010 Run lifecycle is diagnosable from logs: run started (run id, agent id, version, cases), case finished (status, reason code, duration, cost), run finished / failed (reason code) · each lifecycle event present once per run / case · AC-44, V-13
- NFR-011 Eval contracts are identical in both `@devdigest/shared` copies; client imports from shared are type-only; applied migrations untouched; no `mcp/` or `e2e/` consumer breaks · contract-identity test passes; `git diff` shows no change to applied migration files · AC-12, V-10
- NFR-012 Runs and results are kept until their agent is deleted; deleting a case keeps run snapshots · AC-28, AC-41
- NFR-013 Every AC runs without a live LLM, GitHub or network; `verify:l06` is green offline without API keys · `verify:l06` wall time ≤ 120 s on the dev laptop, offline, both with Docker stopped (integration test skipped) and with Docker running (then it includes only one small integration test: migrations apply + eval routes respond), so it fits the pre-push gate's 150 s internal timeout · V-2
- NFR-014 The pre-push gate costs nothing for other commands and is bounded for pushes · non-push calls: no check started; push: internal timeout 150 s, settings timeout 180 s · AC-43, V-8, V-15
- V-1 NFR-005 · Measurement · local stack, one agent with 50 cases and 200 completed runs of 50 results, 20 requests per endpoint · p95 ≤ 300 ms for IF-1, IF-7, IF-8, IF-9
- V-2 NFR-013, FR-055 · Measurement · dev laptop, network off, no API keys in env; once with Docker stopped and once with Docker running · `cd server && pnpm verify:l06` exits 0 in ≤ 120 s both times; with Docker stopped the integration test reports skipped, with Docker running exactly one small integration test (migrations apply + eval routes respond) runs and passes
- V-3 SC-001, FR-021 · Demonstration (user) · seeded Security Reviewer, ≥ 8 cases, a real model; three full runs: baseline prompt → changed prompt (one instruction removed) → deliberately bad prompt (e.g. "Report only style nits") · the three runs' metrics are recorded in the PR; the bad prompt lowers recall or precision by ≥ 0.10 vs baseline, and the changed prompt moves ≥ 1 metric
- V-4 US-1 · Demonstration · seeded stack, stubbed or real LLM · Evals tab → Run all evals → cards and rows fill; run shows model, vN, ds-…, cost
- V-5 SC-002, SC-003, US-2..US-4 · Demonstration (video, user) · real stack · video: finding → case → run → metrics → prompt change → second run → comparison
- V-6 US-3 · Demonstration (user) · two real full runs · screenshot of the compare modal attached to the PR
- V-7 FR-057, SC-004, EC-27 · Demonstration (user) · Claude Code sessions on this branch with the gate registered; at least one push attempted while `verify:l06` is red · the PR documents one real caught case: the command the agent tried, the deny reason it received, what was fixed, and the later green push
- V-8 FR-057, FR-059, FR-060, FR-061, EC-27, EC-28, NFR-014 · Inspection + demonstration · the hook script and settings · the command run is a constant; no `tool_input` text reaches a shell; no env dump; output tail ≤ 20 lines with token-like strings redacted; registration sits in `PreToolUse` / `Bash` next to the existing gates; with dependencies removed or a sleep-forever check the push is denied with the matching reason; with the override variable set the push is allowed and logged
- V-9 FR-062, FR-063, FR-064, FR-067, FR-068, SC-005 · Demonstration (user) · `evals/`, a model; `eval:repeat skills/unit-testing -n 3 --label removed` on the current SKILL.md, then restore the two rules, then `-n 3 --label restored`, `eval:delta removed restored` · `-n 3` is not capped to 2; the delta shows the practices for the two rules lower under `removed` and at ≥ the case threshold (0.8 for new cases, 1.0 for the existing two) under `restored`; case count 3–4; substring-checkable practices use grounding; the PR includes the delta table
- V-10 FR-055, FR-069, NFR-011, §10.4 · Inspection · the PR · the PR description lists what `verify:l06` checks; no applied migration file changed; §10.4 limitations present; the server-unit workflow's path filter includes the three paths of FR-069
- V-11 NFR-008 · Inspection + demonstration · keyboard only · every new control reachable by Tab, operable with Enter/Space, modals close on Esc with focus returned
- V-12 NFR-009 · Inspection · new client code · no inline user-facing strings; formats via locale helpers
- V-13 NFR-010 · Inspection · one run in the dev log · one started, one per-case, one finished/failed record with the listed fields
- V-14 NFR-004 · Measurement (user) · one seeded 8-case full run on the default model · the run's cost is recorded in the PR next to the case count
- V-15 NFR-014 · Measurement · 5 non-push Bash calls in a session · each passes the gate in < 1 s

## Scope
**In:**
- **server:** the `modules/evals` module (cases, draft, runs, dashboards); a new migration; boot reaper; seed cases; `verify:l06`.
- **shared:** a new `contracts/eval.ts` in both vendored copies.
- **client:** FindingCard action, Case Editor, agent Evals tab, `/eval` and `/eval/[agentId]`, compare modal, trend chart, nav entry.
- **harness:** `.claude/hooks/pre-push-gate.py` and its registration in `.claude/settings.json`.
- **evals:** `forbidden` substrings, the trial cap raised to 5, 2 new unit-testing cases, and the unit-testing SKILL.md rules restored after the user stop point.
- **CI:** the server-unit path filter.
- **docs.**

**Out:**
- P-1..P-5, skill-level evals (SRC-8), and an LLM judge in the product pipeline.
- `reviewer-core` changes, `mcp/`, `e2e/`.
- Model-backed runs by agents: V-3, V-5, V-6, V-7, V-9 and V-14 are run by the user.
- Commit, push, PR, and applying the migration.

## Context
- **Insights that apply:**
  - server 2026-11-27 (drift): change both shared copies; the eval file must be identical.
  - server 2026-11-27 (applied migrations): add a new migration only.
  - server 2026-11-27 (seeded PR has no patches): the draft returns `diff_unavailable` in demos.
  - server 2026-12-01 (unhandled rejection): use `void …catch`, never `platform/jobs.ts`.
  - server 2026-12-01 (no transactions, version race): snapshot the config once at start; use unique and partial indexes for races.
  - server 2026-12-01 (5xx leak): store and return reason codes only.
  - server 2026-12-04 (empty body arrives as null): optional bodies use `.nullish()`.
  - server 2026-12-05 (redacted log keys): never log content, and avoid the key names `content`, `diff`, `body`, `text`, `preview`.
  - server 2026-12-08 (warn lines without DB): no test counts warn lines.
  - server 2026-12-13 ("a single call" is retried): the AC-5 stub fixes single-pass and no repair retries.
  - server 2026-12-14 (wall-clock flakes): timing tests measure CPU time.
  - server 2026-12-20 ×2: verify:l06 is committable; the template tables cannot hold history.
  - client 2026-12-02 ×4: type-only shared imports plus mirrored limits with a sync test; `meta.silentError` for inline errors; `ariaLabel` on Checkbox; draft held above the tabs.
  - client 2026-11-27: use `fireEvent`.
  - client 2026-12-13: `eval.json` is a leftover and gets rewritten.
  - client 2026-12-05: restart `next dev` after adding route folders.
- **Constraints:**
  - C1 `contracts/eval.ts` is byte-identical in `server/src/vendor/shared` and `client/src/vendor/shared`, re-exported from both `index.ts` (CLAUDE.md; spec D-11).
  - C2 Never edit `server/src/db/migrations/0000..0015`. Generate with `cd server && pnpm db:generate`. Applying is left to the user (CLAUDE.md; server/AGENTS.md).
  - C3 Repository methods take `workspaceId` and filter explicitly (server/AGENTS.md).
  - C4 Route Zod schemas check shape only (→ `validation_error`). `name_required`, `duplicate_case_name`, `invalid_diff`, `expectation_*`, `invalid_line_range`, limit codes, `unsupported_owner_kind` and `no_eval_cases` come from service checks via `AppError` (spec §9.2 order note; `app.ts:161-171`).
  - C5 A new module is `modules/evals/routes.ts` plus one entry in `modules/index.ts`. Container getters compose narrow ports (server/AGENTS.md; `container.ts:182-229`).
  - C6 Client data goes only through `src/lib/hooks/*` → `src/lib/api.ts`. Strings go in `messages/en/*.json`. Primitives come from `@devdigest/ui`. Each `_components/<Name>/` has its own test (client/AGENTS.md).
  - C7 The client uses `import type` only from `@devdigest/shared`. Limits are mirrored in `src/lib/evals.ts` with a sync test (client Insights 2026-12-02).
  - C8 Logs are content-free: ids, counts, status, model, cost, durations (NFR-003; `app.ts:54-62`).
  - C9 A failure is state: a per-case try/catch stores a reason code, and the run is started fire-and-forget with `.catch` (`reviews/service.ts:133`).
  - C10 Untrusted size checks run before any synchronous parse or diff. Never loop over `start..end` of user or model line numbers (`reviewer-core/src/grounding.ts:41-46` is known debt; do not copy it).
  - C11 `reviewer-core` is unchanged; `reviewPullRequest` is consumed as is (spec §4a).
  - C12 Client tests use `fireEvent` with `renderWithProviders`/`mockFetch` from `client/src/test/render.tsx` and `vi.mock('next/navigation')` (react-testing-library overrides).
  - C13 The gate's command is a constant argv run without a shell. It never prints env. The root comes from `CLAUDE_PROJECT_DIR`, else the script's own location (FR-059).
  - C14 `evals/` uses **pnpm** (`evals/pnpm-lock.yaml`). Agents never run model-backed evals (`eval:skills`, `eval:repeat`); the user does (D-8).
  - C15 No agent commits, pushes or applies the migration (implement §8).
- **Decisions from round 1:**
  - Q-1 → (a): latest vs immediately previous full run; different dataset → `dataset_changed` with all deltas null (D-5).
  - Q-2 → (a): dedicated `contracts/eval.ts` (D-11).
  - Q-3 → (a): the user runs the model demos at stop points; trial cap raised to 5 (D-8, FR-067).
  - Q-4 → (a): threshold 0.8 for the new cases (FR-068).
  - Q-5 → (a): CI path filter (FR-069).
  - CH-1..CH-13 and R-1..R-10 accepted.
  - Parallel tasks share one uncommitted working tree, so `isolation: worktree` is **not** used: a worktree starts from HEAD and would miss Wave 1. Tasks in one wave own disjoint files. A typecheck error in a file owned by a sibling task is reported, not fixed.

## Steps

### S1 — Eval contracts, identical in both copies [shared]
- **Files:**
  - `server/src/vendor/shared/contracts/eval.ts` (new) and `client/src/vendor/shared/contracts/eval.ts` (new, byte-identical).
  - `server/src/vendor/shared/index.ts`, `client/src/vendor/shared/index.ts` (modify: `export * from './contracts/eval.js'`).
  - `server/src/vendor/shared/contracts/knowledge.ts`, `client/…/knowledge.ts` (modify: move `EvalCase` out).
  - `server/src/vendor/shared/contracts/eval-ci.ts`, `client/…/eval-ci.ts` (modify: move `EvalCaseInput`, `EvalTrendPoint`, `EvalDashboard` out).
  - `server/test/eval-contracts.test.ts` (new).
- **Change:**
  - Define every §9.1 type: `EvalExpectation`, `EvalPrMeta`, `EvalCase`, `EvalCaseInput`, `EvalCaseListItem`, `EvalCaseDraft`, `EvalConfigSnapshot`, `EvalRunSummary`, `EvalCaseResult`, `EvalRunDetail`, `EvalTrendPoint`, `EvalAlert`, `EvalDashboard` (with `range_days` and nullable deltas), `EvalOverview`.
  - Also define `EvalRunStartInput` (`{case_ids?: string[]}` nullish), `EvalRunAllResult`, the enums `EvalRunStatus`, `EvalRunScope`, `EvalCaseStatus`, `EvalMatchLabel`, `EvalReasonCode`, and `EVAL_LIMITS` (the §9.3 values).
  - Shapes only (C4): no `.max` on name, `owner_kind: EvalOwnerKind` not a literal, ints are `z.number().int()`.
  - Keep `EvalRun`, `EvalPerTrace`, `EvalOwnerKind`, `EvalRunRecord`, `EvalRunResult` unchanged (Q-9; `server/test/contracts.test.ts:19,197`).
  - Reuse `Severity` and `FindingCategory` from `./findings.js`; check the exported names. Imports must be the same text in both copies.
  - Test: read both files and assert string equality (AC-12). Parse one valid sample per type. Assert `EvalDashboard` accepts all-null deltas.
- **Skills:** zod, typescript-expert.
  1. Define schemas once and use `z.infer` types.
  2. `.nullish()` for optional request fields, `.nullable()` for response fields that are present but empty.
  3. No refinements carrying domain rules; those live in the service.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-contracts.test.ts test/contracts.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` · `cd client && pnpm typecheck 2>&1 | tail -20`
- **Covers:** AC-12, NFR-011 · **Depends on:** —

### S2 — Schema and migration [server db]
- **Files:**
  - `server/src/db/schema/eval.ts` (modify).
  - `server/src/db/migrations/0016_*.sql` and `server/src/db/migrations/meta/*` (new, generated).
- **Change:**
  - `eval_cases`:
    - Add `agent_id uuid NULL REFERENCES agents(id) ON DELETE CASCADE`, `source_finding_id uuid NULL` (no FK), `created_at`, `updated_at`.
    - Unique index `(agent_id, lower(name))` for `duplicate_case_name`; it also leads with `agent_id`, so that FK is indexed.
    - Index `(workspace_id)`: the template FK has no index.
  - New `eval_suite_runs`:
    - Columns: id, workspace_id FK cascade, agent_id FK agents cascade, scope, status, started_at, finished_at, `config` jsonb (EvalConfigSnapshot), dataset_version, cases_total, cases_done, cases_passed, cases_errored, trials, recall, precision, citation_accuracy (nullable double), invalid_citations, cost_usd, duration_ms, error.
    - Indexes: `(agent_id, started_at desc)` covers the agent_id FK; `(workspace_id, started_at desc)` covers the workspace FK; partial unique `(agent_id) WHERE status = 'running'` (FR-023 race-safe).
  - New `eval_case_results`:
    - Columns: id, run_id FK `eval_suite_runs` cascade, case_id uuid **without FK**, case_name, `snapshot` jsonb (diff, pr_meta, expectations), status, `findings` jsonb, matched_must_find, must_find_total, must_not_flag_hits, invalid_citations, cost_usd, duration_ms, error, finished_at.
    - Indexes: `(run_id)` covers the FK; `(case_id, finished_at desc)` for the latest status per case.
  - The template `eval_runs` is left unused and unchanged. Run `cd server && pnpm db:generate`. **Applying the migration is left to the user.**
- **Skills:** drizzle-orm-patterns, postgresql-table-design, onion-architecture.
  1. Every FK not led by a PK or index gets an index.
  2. Use `timestamptz` and `double precision`; never edit an applied migration.
  3. Push uniqueness and "one running run" invariants into DB constraints, not read-then-write.
- **Verify:** `cd server && pnpm db:generate && pnpm typecheck 2>&1 | tail -20` · `git status --porcelain server/src/db/migrations` shows only new files.
- **Covers:** FR-006, FR-023, FR-065, NFR-012 (via AC-28, AC-41) · **Depends on:** S1

### S3 — Evals module: constants, validation, draft helpers [server]
- **Files:**
  - `server/src/modules/evals/constants.ts` (new): error codes and `EVAL_LIMITS` re-export.
  - `server/src/modules/evals/helpers.ts` (new).
  - `server/test/eval-helpers.test.ts` (new).
- **Change:** pure functions.
  - `validateCaseInput(input, existingNames, caseCount)` → first `{code, details}` in §9.2 order:
    - `name_required`, `name_too_long`, `duplicate_case_name` (case-insensitive).
    - `diff_too_large`, checked **before** `parseUnifiedDiff`.
    - `invalid_diff`, `too_many_expectations`, `invalid_line_range`, `expectation_file_not_in_diff`.
    - `expectation_outside_diff` for must_find only: iterate the hunks' `newLineNumbers`, never the start..end range.
    - `too_many_cases`, `unsupported_owner_kind`.
    - `end_line` defaults to `start_line`.
  - `slugify(title)` and `nextFreeName(base, taken)` (`-2`, `-3` …).
  - `fileSectionOf(rawDiff, path)`: the unified text of one file.
  - Tests:
    - Every code.
    - An expectation `end_line` of 2_147_483_647 answers immediately.
    - **Timing test:** a 100,000-char worst-case diff (50k `+a` lines; a single unbroken line; a hunk header claiming `+1,999999999`) parses and validates under 300 ms CPU (`process.cpuUsage`, best of 3).
- **Skills:** onion-architecture, fastify-best-practices.
  1. Domain rules are pure functions with no I/O, unit-tested directly.
  2. Raise `AppError` with a stable `code`; never return driver text.
  3. Bound untrusted input before any synchronous parse.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-helpers.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-15 (rules), EC-21, EC-22, EC-23, NFR-006 · **Depends on:** S1

### S4 — Cases CRUD and draft-from-finding: repository, service, routes [server]
- **Files:**
  - `server/src/modules/evals/repository.ts`, `service.ts`, `routes.ts` (new).
  - `server/src/modules/index.ts` (modify).
  - `server/src/platform/container.ts` (modify: `get evals()` with ports).
  - `server/test/eval-cases.it.test.ts` (new).
- **Change:**
  - IF-1..IF-5.
  - Repository: every method takes `workspaceId`.
    - Case list with latest-result status, from `eval_case_results` ordered by `finished_at`, across all scopes.
    - Create, update, delete.
    - `findingForDraft(ws, findingId)`: finding ⋈ review (`workspace_id`) ⋈ PR, returning title, body, agent id, triage timestamps.
  - Service:
    - FR-001..FR-005 via S3. Agent existence is checked → 404. FR-008 → 409 `finding_not_triaged`. Missing agent → 409 `agent_missing`.
    - FR-009: name from slug plus the next free suffix. The `diff_unavailable` warning is FR-012.
  - Container port `fileDiff(ws, prId, path)`: the stored `pr_files.patch` with a synthetic header first, then a `git diff` section via `container.git` + `fileSectionOf`. Wired in `container.ts`, so the service never imports `reviews/diff-loader` internals.
  - Routes: Zod params and bodies (shape); IF-5 body `.nullish()`; 201 on create.
  - IT tests: AC-15 (every listed code incl. `validation_error`), AC-16 (insert result rows directly), AC-17 for IF-1..IF-5, AC-18, AC-19.
- **Skills:** onion-architecture, fastify-best-practices.
  1. route → service → repository; routes hold no queries and no logic.
  2. A service gets narrow ports from the container, never another module's internals (§10).
  3. Validate shape on the route schema; don't `parse()` in handlers.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-cases.it.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (needs Docker; self-skips without it)
- **Covers:** AC-15, AC-16, AC-17 (IF-1..IF-5), AC-18, AC-19, NFR-001 · **Depends on:** S2, S3

### S5 — Mechanical scoring and dataset version [server]
- **Files:**
  - `server/src/modules/evals/scoring.ts` (new).
  - `server/src/modules/evals/dataset-version.ts` (new).
  - `server/test/eval-scoring.test.ts` (new).
- **Change:**
  - `normalizePath` (strip `a/`, `b/`, `./`; case-sensitive).
  - `overlaps(a, b)` by arithmetic: `a.start <= b.end && b.start <= a.end`.
  - `scoreCase(expectations, grounded, droppedCount)` → status, labelled findings, matched/total, must_not_flag hits, invalid citations, per §10.3.
  - `aggregateRun(results)`: null denominators, `cost` null if any case cost is null, trials = cases executed.
  - `datasetVersion(snapshotCases)`: `ds-` + the first 8 hex chars of sha256 over the canonical JSON of the cases, sorted (order-independent).
  - Tests:
    - AC-1..AC-9, AC-11, AC-6, AC-7.
    - The scoring function has no LLM parameter (AC-5 part 2: called on stored outputs, 0 calls).
    - A finding with `end_line` 2^31−1 scores instantly.
- **Skills:** onion-architecture, typescript-expert.
  1. Pure domain code: no I/O, no container.
  2. Represent nullable metrics explicitly (`number | null`); never `NaN`.
  3. Discriminated unions for case status and match label.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-scoring.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-1..AC-9, AC-11, FR-020, FR-025, FR-027, EC-8..EC-13 · **Depends on:** S1

### S6 — Dashboard helpers: delta, alert, trend, sparkline [server]
- **Files:**
  - `server/src/modules/evals/dashboard-helpers.ts` (new).
  - `server/test/eval-dashboard-helpers.test.ts` (new).
- **Change:**
  - `computeDelta(latest, previous)`: all null when there is no previous run or the dataset versions differ; one field null when either value is null.
  - `computeAlert(latest, previous)` per D-5: compare only with the immediately previous **completed full** run. Different dataset → `dataset_changed`. Same dataset with any drop ≥ 0.02 → `regression` listing every changed metric with its delta. Otherwise null.
  - `toTrendPoint(run)`, `sparkline(runs, 10)`, `rangeStart(now, days ∈ {7,30,90})`.
  - Tests: the three AC-35 scenarios (incl. v5/v6/v7) at unit level, exactly the 0.02 boundary, and null metrics.
- **Skills:** onion-architecture, typescript-expert.
  1. Pure functions with an injected `now`.
  2. One rule, one place: the alert and delta rules live only here.
  3. Explicit null handling in arithmetic.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-dashboard-helpers.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** FR-045, FR-066, FR-046 (logic), AC-35 (logic) · **Depends on:** S1

### S7 — Client API, hooks and limits mirror [client]
- **Files:**
  - `client/src/lib/api.ts` (modify: IF-1..IF-10 functions).
  - `client/src/lib/hooks/evals.ts` (new).
  - `client/src/lib/hooks/index.ts` (modify).
  - `client/src/lib/evals.ts` (new: `EVAL_LIMITS_MIRROR`).
  - `client/src/lib/evals.test.ts` (new).
  - `client/src/lib/hooks/evals.test.tsx` (new).
- **Change:**
  - An `evalKeys` factory.
  - Queries: `useEvalCases`, `useEvalDashboard(agentId, days)`, `useEvalOverview`, `useEvalRun(id)` (refetchInterval 2 s while `running`; on finish, invalidate the cases, dashboard and overview keys), `useEvalRunDetail`.
  - Mutations: `useCreateEvalCase`, `useUpdateEvalCase`, `useDeleteEvalCase`, `useEvalCaseDraft`, `useStartEvalRun`, `useRunAllEvals`.
  - Mutations whose error is rendered inline set `meta: { silentError: true }`.
  - The mirror test asserts equality with the shared `EVAL_LIMITS` (the test file may import the value; app code may not).
  - Hook test: polling stops on `completed` and invalidates (part of AC-27).
- **Skills:** frontend-architecture, react-best-practices, next-best-practices; react-testing-library (tests).
  1. Hooks that call `api` or own a query key live in `src/lib/hooks`, and invalidation lives in the mutation hooks (§6).
  2. Only `import type` from `@devdigest/shared`.
  3. Tests use `renderWithProviders` + `mockFetch`.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run src/lib/evals.test.ts src/lib/hooks/evals.test.tsx --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** FR-032 (client), AC-27 (polling part) · **Depends on:** S1

### S8 — Case Editor modal (shared component) [client]
- **Files:**
  - `client/src/components/eval-case-editor/EvalCaseEditor.tsx`, `helpers.ts`, `constants.ts`, `EvalCaseEditor.test.tsx`, `helpers.test.ts` (new).
  - `client/messages/en/evalCase.json` (new).
- **Change:**
  - FR-013..FR-018, FR-010, FR-011, FR-012 notice.
  - The draft lives in the modal root across the Diff / Files / PR meta tabs.
  - Expected output is a JSON textarea. `validateDraft` checks the same rules as S3 and returns the first message, in the order "invalid JSON" → shape ("Expectation N: file is required") → rules.
  - Diff size is checked against the mirror **before** parsing. Reuse `components/diff-viewer/helpers.ts` for the Files list (+/− counts).
  - "+ Finding skeleton". A must_not_flag draft needs the confirm checkbox (`ariaLabel`).
  - Run on save → one run with `case_ids: [id]`. Run case is enabled only when saved and clean.
  - Discard confirm on Cancel / Esc. Server 409/422 shown inline.
  - All diff and PR text is rendered as plain text (`<pre>`, `<textarea>`), never Markdown or HTML.
  - Tests: AC-21, AC-22, AC-23, AC-24, AC-42; a `helpers.test.ts` timing check on a 100,000-char diff.
- **Skills:** frontend-architecture, react-best-practices, next-best-practices; react-testing-library.
  1. A cross-route component goes in `src/components/<name>/`, never imported sideways from a route.
  2. Business validation in `helpers.ts`, constants in `constants.ts`, copy in `messages/en`.
  3. Query by role and name; use `fireEvent`.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run src/components/eval-case-editor --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-21, AC-22, AC-23, AC-24, AC-42, FR-010..FR-018, EC-21, EC-24, NFR-002 · **Depends on:** S7

### S9 — FindingCard "Turn into eval case" [client]
- **Files:**
  - `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx` (modify).
  - `…/FindingCard/_components/TurnIntoEvalCase/TurnIntoEvalCase.tsx` and `TurnIntoEvalCase.test.tsx` (new).
  - `client/messages/en/prReview.json` (modify: action, hint, `agent_missing` text).
- **Change:**
  - The action comes after Accept/Dismiss (flask-like icon from `@devdigest/ui`). It is disabled with the hint while untriaged and shows a spinner while the draft loads.
  - On success it opens `EvalCaseEditor` with the draft; `agent_missing` is shown inline in the action row.
- **Skills:** frontend-architecture, react-best-practices; react-testing-library.
  1. Keep FindingCard presentational; the new child owns the hook and the modal.
  2. Pass the disabled reason as visible text and an accessible description.
  3. `fireEvent` + `mockFetch`, asserting one draft request.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/FindingCard" --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-20, FR-007, FR-008, FR-012 (client), EC-1..EC-3 (client) · **Depends on:** S7, S8

### S10 — Shared eval display components [client]
- **Files:**
  - `client/src/components/eval/` (new): `MetricCards/`, `RecentRunsTable/`, `CompareRunsModal/`, `TrendChart/`, `Sparkline/`, `helpers.ts`, `helpers.test.ts`, each folder with its own `*.test.tsx`.
  - `client/messages/en/evalUi.json` (new).
- **Change:** presentational components only; they take contract types as props.
  - `helpers.ts`:
    - Formatting: percent, points delta "▲4pt"/"▼2pt", cost via the existing cost format, `—` for null with a reason tooltip.
    - `lineDiff(a, b)`: LCS over lines, bounded to 2,000 lines per side, else the "prompt too large to diff" text; a timing test with 2,000×2,000 lines.
    - `caseFlips(runA, runB)`, `configDiffs` (provider, model, strategy, skills "name v1 → v2").
  - `RecentRunsTable`: checkbox `ariaLabel` "Select run vN, <date time>"; exactly 2 selected enables Compare and disables the rest.
  - `CompareRunsModal`: older → newer, FR-048/FR-049, prompt diff as text, focus trap, Esc closes.
  - `TrendChart`: recharts `LineChart` with a fixed size. Separate the series segment per dataset version so lines break at the change. Focusable points (custom dot `tabIndex=0`) with an accessible tooltip, a text summary, and the mixed-set warning.
  - `MetricCards`: hide the delta when it is null.
- **Skills:** frontend-architecture, react-best-practices, next-best-practices; react-testing-library.
  1. Pure display: components are props-only, with no hooks calling `api`.
  2. Domain math (deltas, diffs, flips) in `helpers.ts` with unit tests.
  3. Render untrusted prompt text as text; no `dangerouslySetInnerHTML`.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run src/components/eval --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-37, AC-38, AC-39, AC-46 (client), AC-47 (client), FR-047..FR-053, FR-050, EC-18..EC-20, EC-25, EC-26, NFR-008 · **Depends on:** S1

### S11 — Run executor and run repository [server]
- **Files:**
  - `server/src/modules/evals/run-repository.ts` (new).
  - `server/src/modules/evals/run-executor.ts` (new).
  - `server/src/modules/evals/ports.ts` (new).
  - `server/test/helpers/eval-store.ts` (new: in-memory store fake).
  - `server/test/eval-run-executor.test.ts` (new).
- **Change:**
  - Ports: `EvalRunStore` (create run with snapshot, update progress, save case result, finish run), `resolveLlm(provider)`, `logger`, `now`.
  - `executeRun(runId, snapshot)`. For each snapshot case:
    - Parse the case diff.
    - Call `reviewPullRequest({systemPrompt, model, diff, llm, strategy, skills, task: prTitle, prDescription})` with no callers, repoMap, specs or intent (FR-021).
    - `scoreCase` with `review.findings` and `dropped.length`. Save the result and `cases_done`.
    - On a thrown error, the reason comes from `llm_unavailable` (resolve failed) or `classifyLlmFailure`. Continue with the next case.
  - Finish with `aggregateRun`: `failed` with the first reason when every case errored (FR-028, FR-029).
  - Logs: `run started` (runId, agentId, agentVersion, cases), `case finished` (caseId, status, reason, durationMs, costUsd), `run finished|failed`. Ids and numbers only.
  - Unit tests (stub LLM from `src/adapters/mocks.ts`):
    - AC-5: single-pass, 8 calls.
    - AC-10: a stub that waits for release, plus case edits and deletes in the fake store during the run.
    - AC-31: throws for case 2 / for all cases / a missing provider / invalid output.
    - AC-44: captured pino stream with markers.
    - AC-46: one null cost.
- **Skills:** onion-architecture, fastify-best-practices, typescript-expert.
  1. The application service depends on ports; infrastructure is injected (§4, §5).
  2. Failure is state: catch per case, store the reason code, never rethrow out of the background job.
  3. Repositories return rows; no business rules in SQL.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-run-executor.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-5, AC-10, AC-31, AC-44, AC-46, FR-021, FR-022, FR-026..FR-029, NFR-003, NFR-004, NFR-007, NFR-010, EC-5, EC-14, EC-30 · **Depends on:** S2, S4, S5

### S12 — Run service, routes, rate limit, boot reaper [server]
- **Files:**
  - `server/src/modules/evals/run-service.ts` (new).
  - `server/src/modules/evals/routes.ts` (modify: IF-6..IF-10).
  - `server/src/platform/container.ts` (modify).
  - `server/src/app.ts` (modify: reaper).
  - `server/test/eval-runs.it.test.ts` (new).
- **Change:**
  - `startRun(ws, agentId, caseIds?)`:
    - 404 for a foreign agent or case. `no_eval_cases` → 422.
    - Read the agent config, current version and effective skills (name + version, via `container.skills.effectiveForAgent`) **once** into the snapshot.
    - Insert the run with `status: running`. A unique-violation on the partial index → 409 `eval_run_in_progress`.
    - Answer 202 with the summary, then `void executor.executeRun(...).catch(log)`. Scope is `case` when exactly one id is given (FR-033).
  - `runAll` (FR-043).
  - `getRunDetail` sets `case_deleted` where the case row is gone.
  - `dashboard(ws, agentId, days)`: full runs only, within the range, using the S6 helpers.
  - `overview(ws)`: agents with ≥1 case or run, latest run, sparkline 10, recent 20.
  - IF-6 and IF-10 share a rate limit: `config.rateLimit {max: 10, timeWindow: '1 minute', groupId: 'eval-run-start'}`. The 429 test builds the app with `rateLimit: true`.
  - `app.ts`: `reapStaleEvalRuns` → `failed`/`interrupted`, in its own try/catch next to `app.ts:112-117`.
  - IT tests: AC-13, AC-14, AC-16 (via a real run), AC-17 (IF-6..IF-8), AC-25, AC-28, AC-30, AC-34, AC-35, AC-41, AC-45, AC-47, plus the 429.
- **Skills:** onion-architecture, fastify-best-practices.
  1. The route is thin: params/body schema → one service call → status code.
  2. Composition root: wire ports in `container.ts` only.
  3. Every query filters `workspace_id`.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-runs.it.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (Docker)
- **Covers:** AC-13, AC-14, AC-16, AC-17 (IF-6..IF-8), AC-25, AC-28, AC-30, AC-34, AC-35, AC-41, AC-45, AC-47, FR-019, FR-023, FR-024, FR-030..FR-033, FR-041..FR-046, FR-065, FR-066, EC-6, EC-7, EC-15..EC-17, EC-29, NFR-001, NFR-012 · **Depends on:** S6, S11

### S13 — Seed eval cases [server]
- **Files:**
  - `server/src/db/seed-eval-cases.ts` (new: 8+ curated cases).
  - `server/src/db/seed.ts` (modify).
  - `server/test/eval-seed.it.test.ts` (new).
- **Change:**
  - At least 8 cases for "Security Reviewer": ≥ 5 must_find, ≥ 2 must_not_flag, ≥ 1 no-findings.
  - Secret-like strings are obviously fake and match no provider pattern, e.g. `FAKE_STRIPE_KEY_FOR_EVAL_ONLY` (no `sk_live_`/`ghp_` prefixes; A-4).
  - Idempotent: skip a name that already exists for the agent.
  - Every seed case passes S3 `validateCaseInput`, asserted in the test (AC-40: seed twice).
- **Skills:** drizzle-orm-patterns, postgresql-table-design, onion-architecture.
  1. Idempotent seed via an existence check or `onConflictDoNothing` on the unique index.
  2. Seed data passes the same validation as the API.
  3. No real secrets.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/eval-seed.it.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-40, FR-054 · **Depends on:** S3, S12

### S14 — Agent editor Evals tab [client]
- **Files:**
  - `client/src/app/agents/[id]/_components/AgentEditor/constants.ts`, `AgentEditor.tsx`, `AgentEditor.test.tsx` (modify).
  - `…/AgentEditor/_components/EvalsTab/EvalsTab.tsx`, `EvalsTab.test.tsx`, `helpers.ts` (new).
  - `client/messages/en/agents.json` (modify: `editor.tabs.evals`).
  - `client/messages/en/eval.json` (rewrite to the spec copy).
- **Change:**
  - The `evals` tab comes after `context` (`?tab=evals`).
  - Contents: EVAL METRICS via `MetricCards`, "Eval cases · P / N passing", case rows (status icon + label, "expected N finding(s), got M"/"never run", chip, Run/Edit/Delete with names).
  - "Run all evals" reads "Running k/N" while running. History uses `RecentRunsTable` + `CompareRunsModal`. Links to "View full dashboard →". Empty state.
  - Delete asks for confirmation. Edit and New open `EvalCaseEditor`.
  - Tests: AC-26 (incl. null deltas), AC-27, AC-29, AC-46 ("—").
- **Skills:** frontend-architecture, react-best-practices, next-best-practices; react-testing-library.
  1. The route container composes hooks; display comes from the shared components.
  2. Keep the selected tab in the URL search params.
  3. Icon buttons carry accessible names ("Run case <name>").
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run "src/app/agents/[id]" --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-26, AC-27, AC-29, AC-46, FR-034..FR-039, FR-050, EC-7 · **Depends on:** S7, S8, S10

### S15 — Eval Dashboard overview and sidebar [client]
- **Files:**
  - `client/src/vendor/ui/nav.ts` (modify: SKILLS LAB entry `{key: "eval", label: "Eval Dashboard", href: "/eval"}` after Conventions, using an existing `IconName`).
  - `client/src/app/eval/page.tsx` (new).
  - `client/src/app/eval/_components/EvalOverviewView/EvalOverviewView.tsx`, `EvalOverviewView.test.tsx` (new).
- **Change:**
  - FR-040..FR-043: agent cards (model chip, "Last run vN · date time · P/T pass" or "No runs yet", `Sparkline`, RECALL/PREC/CITE).
  - Recent runs (20) with bars, status when not completed.
  - "Run all agents" → "Started N runs · skipped M". Empty and error states.
  - The nav label follows the existing `nav.ts` inline-label pattern; this is noted under Risks.
  - Tests: AC-32 (incl. the sidebar active state via `activeKeyFor`) and AC-33.
- **Skills:** frontend-architecture, next-best-practices, react-best-practices; react-testing-library.
  1. `page.tsx` stays thin and renders a colocated view component.
  2. Locale-aware date and percent formatting via the helpers.
  3. Assert visible text and roles, not implementation details.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run src/app/eval src/components/app-shell --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-32, AC-33, FR-040..FR-043 · **Depends on:** S7, S10

### S16 — Agent eval dashboard page [client]
- **Files:**
  - `client/src/app/eval/[agentId]/page.tsx` (new).
  - `client/src/app/eval/[agentId]/_components/AgentEvalDashboard/AgentEvalDashboard.tsx`, `AgentEvalDashboard.test.tsx`, `helpers.ts` (new).
- **Change:**
  - FR-044: back link, name and model chip, "Regression harness · N runs on the M-case set".
  - Agent selector; range selector 7/30/90 kept in `?days=` (default 30).
  - "Run eval" with progress. Alert banner: `regression` as a warning with the generated sentence, `dataset_changed` as info.
  - `MetricCards` with sparklines, `TrendChart`, `RecentRunsTable` + Compare. Compare selection resets when the agent or range changes.
  - Test: AC-36 (banner text, "30 days", "Run eval", no-runs text).
- **Skills:** frontend-architecture, next-best-practices, react-best-practices; react-testing-library.
  1. Keep URL state in search params.
  2. The banner sentence is built in `helpers.ts` from `EvalAlert` with ICU messages.
  3. One render helper per test file.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run "src/app/eval/[agentId]" --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-36, FR-044, FR-045 (client), FR-066 (client), FR-046 · **Depends on:** S7, S10, S15

### S17 — Pre-push gate script and its test [harness]
- **Files:**
  - `.claude/hooks/pre-push-gate.py` (new).
  - `server/test/pre-push-gate.test.ts` (new).
  - `.gitignore` (modify: `.claude/pre-push-gate/`).
- **Change:** modelled on `pr-self-review-gate.py`.
  - Parse stdin JSON. Non-`Bash` tools, or a command without `git … push` → exit 0 immediately. The regex catches compound commands, `git -C <dir> push` and options before `push`.
  - On a push: root = `CLAUDE_PROJECT_DIR`, else `Path(__file__).resolve().parents[2]`. Run the **constant** argv `["pnpm", "verify:l06"]` with cwd `<root>/server`, no shell, timeout 150 s. A test-only env var `PRE_PUSH_GATE_TIMEOUT_S` may only **lower** the timeout.
  - Exit 0 on success. Otherwise exit 2 with a one-line reason ("verify:l06 failed" / "could not run verify:l06" / "verify:l06 timed out") plus the last ≤ 20 output lines, after redacting `sk-…`, `ghp_…`, `github_pat_…`, `xox…`, `AKIA…`, `Bearer …`, and 32+ char hex/base64 runs.
  - Override: `PRE_PUSH_GATE_ACCEPT_RISK` allows the push and appends `{at, command_class: "git push", reason}` to `.claude/pre-push-gate/overrides.log`.
  - Test (spawn `python3`):
    - AC-43: `git status`, `pnpm test` and a `Read` call each exit 0 in < 1 s and start no check.
    - Deny paths: a temp git repo with `server/package.json` whose `verify:l06` is `node -e "process.exit(1)"` → exit 2 plus the reason; a sleep script with timeout 1 s → "timed out"; an output containing `sk-abc…` is redacted.
    - Compound `cd x && git -C . push origin y` is gated.
    - The override is logged.
  - The test never pipes a push against the real repo root (no recursion).
- **Skills:** none from routing besides security, which is excluded.
  1. Never build a shell command from input.
  2. Fail closed on an error during a push; fail open for non-push calls.
  3. Print no environment.
- **Verify:** `python3 -m py_compile .claude/hooks/pre-push-gate.py && cd server && pnpm exec vitest run test/pre-push-gate.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-43, FR-057..FR-059, FR-061, EC-27, EC-28, NFR-014, V-8 (script part) · **Depends on:** —

### S18 — evals: `forbidden` substrings, trial cap 5, two new unit-testing cases [evals]
- **Files:**
  - `evals/src/scoring/pattern-match.ts` (modify: `groundingScore(text, required, forbidden)`).
  - `evals/src/scoring/pattern-match.test.ts` (new).
  - `evals/src/dsl/case.ts` (modify: `forbidden?: string[]` joins the cheap gate).
  - `evals/src/repeat.ts` (modify: `MAX_TIMES = 5`, `DEFAULT_TIMES = 2`).
  - `evals/skills/unit-testing/unit-testing.cases.ts` (modify: +2 cases).
  - `evals/skills/unit-testing/fixtures/<two new fixtures>.ts` (new).
- **Change:**
  - Case 3 targets the removed rule **"LLM fixtures satisfy the output Zod schema"**: a fixture calling an LLM `completeStructured` with a Zod output schema. One practice: "every canned LLM response is valid against the output Zod schema (built via the schema type or parsed with it)".
  - Case 4 targets **"a comment states the expected behaviour before every expect"**, plus no-snapshot (`forbidden: ["toMatchSnapshot", "toMatchInlineSnapshot"]`) and fixed-clock (`grounding: ["vi.useFakeTimers"]`). Grounding and forbidden only check practices independent of the two removed rules (CH-12).
  - New cases `threshold: 0.8`; the existing two keep 1.0 (FR-068).
  - **Do not run model-backed evals.**
- **Skills:** none (no routing rule for `evals/`).
  1. Deterministic substrings for what a substring settles; the judge only for semantics.
  2. Keep the case shape backward compatible (`forbidden` optional).
  3. Do not change the default trial count.
- **Verify:** `cd evals && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run src/scoring/pattern-match.test.ts src/records/stats.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** FR-062, FR-063, FR-067, FR-068 · **Depends on:** —

### S19 — `verify:l06` script, spec-presence check, small integration test, CI path filter [server, CI]
- **Files:**
  - `server/package.json` (modify).
  - `server/test/eval-spec-present.test.ts` (new).
  - `server/test/eval-verify.it.test.ts` (new).
  - `.github/workflows/server-unit.yml` (modify: add `client/src/vendor/shared/**`, `.claude/hooks/pre-push-gate.py`, `specs/eval-pipeline.md` to both `paths:` blocks).
- **Change:**
  - The script is `"verify:l06": "vitest run test/eval-scoring.test.ts test/eval-helpers.test.ts test/eval-dashboard-helpers.test.ts test/eval-run-executor.test.ts test/eval-contracts.test.ts test/pre-push-gate.test.ts test/eval-spec-present.test.ts test/eval-verify.it.test.ts"`. It has no typecheck (Q-8 default).
  - `eval-verify.it.test.ts`: migrations apply, then one `POST /agents/:id/eval-cases` and one `GET /agents/:id/eval-cases` respond; it self-skips without Docker.
  - Measure the wall time with Docker stopped and running (≤ 120 s, V-2).
  - Confirm `git ls-files -v server/package.json` prints `H`.
- **Skills:** onion-architecture (server tests).
  1. Explicit file list, never a pattern.
  2. Hermetic: no network, no keys.
  3. The it test must stay tiny so the gate fits 150 s.
- **Verify:** `cd server && time pnpm verify:l06 2>&1 | grep -E "Test Files|Tests |FAIL|Error|real"`
- **Covers:** FR-055, FR-056, FR-069, NFR-013, V-2, V-10 (CI part) · **Depends on:** S1, S5, S6, S11, S12, S17

### S20 — Register the gate [harness]
- **Files:** `.claude/settings.json` (modify).
- **Change:** append to `PreToolUse` an entry `{matcher: "Bash", hooks: [{type: "command", command: "python3 \"$CLAUDE_PROJECT_DIR/.claude/hooks/pre-push-gate.py\"", timeout: 180}]}` next to the existing two gates. It goes last, after S19 is green.
- **Skills:** none (security excluded). Rules:
  1. Do not reorder or alter the existing hooks.
  2. Settings timeout 180 s > internal 150 s.
  3. A JSON-valid file.
- **Verify:** `python3 -c "import json;d=json.load(open('.claude/settings.json'));print([h['hooks'][0]['command'] for h in d['hooks']['PreToolUse']])"` and `echo '{"tool_name":"Bash","tool_input":{"command":"git status"}}' | python3 .claude/hooks/pre-push-gate.py; echo $?` → `0`
- **Covers:** FR-060, V-8 (registration) · **Depends on:** S17, S19

### USER STOP U1 — V-9 "removed" series (no agent)
The main session asks the user to run `cd evals && pnpm eval:repeat skills/unit-testing -n 3 --label removed` on the current SKILL.md and to confirm before T8 starts.

### S21 — Restore the two unit-testing rules [harness]
- **Files:** `.claude/skills/unit-testing/SKILL.md` (modify).
- **Change:** restore the two rule sections exactly as in `git show 51088ca^:.claude/skills/unit-testing/SKILL.md` (comment-before-every-expect; LLM fixtures satisfy the output Zod schema), the rule count in the intro and the checklist lines. Nothing else changes.
- **Skills:** none. Rules:
  1. A verbatim restore from git history.
  2. Keep the frontmatter unchanged.
  3. The static gate must pass.
- **Verify:** `cd evals && pnpm eval:quality 2>&1 | tail -20` and `git diff 51088ca^ -- .claude/skills/unit-testing/SKILL.md` is empty.
- **Covers:** FR-064 (artifact) · **Depends on:** S18, U1

### S22 — Docs [docs]
- **Files:**
  - `server/README.md` (API map IF-1..IF-10, `verify:l06`, eval module).
  - `client/README.md` (routes `/eval`, `/eval/[agentId]`, Evals tab).
  - `TESTING.md` (reword `:91-94` per server Insights 2026-12-20; a `verify:l06` section; the gate).
  - `evals/README.md` (`forbidden`, trial cap 5).
- **Change:** describe the as-built behaviour, the §10.4 limitations, and what `verify:l06` checks (input for the PR description, V-10).
- **Skills:** — · **Verify:** — · **Covers:** V-10 (docs part), FR-055 · **Depends on:** all build steps

## Execution
| Wave | Task | Agent | Steps | Owns files | Inputs | Outputs | Verify |
|---|---|---|---|---|---|---|---|
| 1 | T1 contracts + schema | implementer | S1–S2 | both `vendor/shared/contracts/{eval,knowledge,eval-ci}.ts`, both `index.ts`, `server/src/db/schema/eval.ts`, `migrations/0016_*` + meta, `server/test/eval-contracts.test.ts` | spec §8, §9.1, §9.3 | `reports/T1.md` | S1 + S2 verify |
| 2 | T2 server cases + draft | implementer | S3–S4 | `server/src/modules/evals/{constants,helpers,repository,service,routes}.ts`, `modules/index.ts`, `platform/container.ts`, `test/eval-helpers.test.ts`, `test/eval-cases.it.test.ts` | T1; spec §6 FR-001..FR-012, §9.2 | `reports/T2.md` | S4 verify |
| 2 | T2b server pure domain | implementer | S5–S6 | `modules/evals/{scoring,dataset-version,dashboard-helpers}.ts`, `test/eval-scoring.test.ts`, `test/eval-dashboard-helpers.test.ts` | T1; spec §10.3, D-5 | `reports/T2b.md` | S5 + S6 verify |
| 2 | T3 client data + editor + FindingCard | implementer | S7–S9 | `client/src/lib/{api.ts,evals.ts,evals.test.ts}`, `lib/hooks/{evals.ts,evals.test.tsx,index.ts}`, `components/eval-case-editor/**`, `FindingCard/**`, `messages/en/{evalCase,prReview}.json` | T1; spec §11, AC-20..AC-24, AC-42 | `reports/T3.md` | S8 + S9 verify |
| 2 | T3b client display components | implementer | S10 | `client/src/components/eval/**`, `messages/en/evalUi.json` | T1; spec FR-047..FR-053, AC-37..AC-39 | `reports/T3b.md` | S10 verify |
| 2 | T6 harness gate + evals | implementer | S17–S18 | `.claude/hooks/pre-push-gate.py`, `server/test/pre-push-gate.test.ts`, `.gitignore`, `evals/src/{scoring/pattern-match*.ts,dsl/case.ts,repeat.ts}`, `evals/skills/unit-testing/**` | spec FR-057..FR-063, FR-067, FR-068 | `reports/T6.md` | S17 + S18 verify |
| 3 | T4a server executor | implementer | S11 | `modules/evals/{run-repository,run-executor,ports}.ts`, `test/helpers/eval-store.ts`, `test/eval-run-executor.test.ts` | T2, T2b reports | `reports/T4a.md` | S11 verify |
| 3 | T5 client pages | implementer | S14–S16 | `client/src/app/agents/[id]/_components/AgentEditor/{constants.ts,AgentEditor.tsx,AgentEditor.test.tsx,_components/EvalsTab/**}`, `client/src/app/eval/**`, `client/src/vendor/ui/nav.ts`, `messages/en/{agents,eval}.json` | T3, T3b reports | `reports/T5.md` | S14–S16 verify |
| 4 | T4b server runs API + seed | implementer | S12–S13 | `modules/evals/run-service.ts`, `modules/evals/routes.ts`, `platform/container.ts`, `app.ts`, `db/seed.ts`, `db/seed-eval-cases.ts`, `test/eval-runs.it.test.ts`, `test/eval-seed.it.test.ts` | T4a report | `reports/T4b.md` | S12 + S13 verify |
| 5 | T7 verify:l06 + CI + registration | implementer | S19–S20 | `server/package.json`, `test/eval-spec-present.test.ts`, `test/eval-verify.it.test.ts`, `.github/workflows/server-unit.yml`, `.claude/settings.json` | T4b, T6 reports | `reports/T7.md` (incl. V-2 timings) | S19 + S20 verify |
| — | U1 user stop | user | — | — | — | `evals/results/repeat-removed.json` | — |
| 6 | T8 restore rules | implementer | S21 | `.claude/skills/unit-testing/SKILL.md` | U1 confirmed | `reports/T8.md` | S21 verify |
| 7 | T9 docs | doc-writer | S22 | `server/README.md`, `client/README.md`, `TESTING.md`, `evals/README.md` | all reports | doc report | — |

Notes:
- Wave-2 tasks run in parallel in one working tree.
- Per-step typecheck errors confined to files owned by a sibling task are reported, not fixed. Each task re-runs its package typecheck once at its checkpoint.
- After wave 5, `/implement` runs plan-verifier, then architecture-reviewer and security-reviewer. T8 runs after U1 and may run after the review stage; T9 runs after stage 3.

## Whole-change verification
- `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run --exclude '**/*.it.test.ts' --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- `cd server && pnpm exec vitest run .it.test --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (Docker; the DB and routes are touched)
- `cd server && time pnpm verify:l06` (V-2: Docker stopped and running, ≤ 120 s each)
- `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- `cd evals && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run src/ --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error" && pnpm eval:quality 2>&1 | tail -5`
- `cmp server/src/vendor/shared/contracts/eval.ts client/src/vendor/shared/contracts/eval.ts`
- `git status --porcelain server/src/db/migrations` lists only the new `0016_*` and meta files (no applied file changed).
- Hand-over (user, before committing): `git add server/package.json && git diff --cached server/package.json | grep verify:l06`.

## Risks & open questions
- In jsdom, recharts renders nothing inside `ResponsiveContainer` (zero size). Tests use fixed-size charts and the focusable point list (S10).
- The `nav.ts` labels are inline English by the existing vendor pattern (`client/src/vendor/ui/nav.ts:21-38`), which is in tension with NFR-009/V-12. This is accepted as the existing pattern; the reviewer should flag it if they disagree.
- Wave-2 parallel tasks in the server and client packages can see each other's half-written files in typecheck (no worktrees, because the changes are uncommitted).
- Migration numbering can collide with other unmerged branches that add `0016`. Re-generate on rebase; never rename an applied file.
- Once S20 registers the gate, every Claude `git push` on this branch runs `verify:l06`. If it is red, the push is denied by design (V-7 is the user's demonstration).
- The CI skills eval (blocking, DeepSeek) runs on this PR because SKILL.md and the cases change. The new cases at 0.8 lower the flake risk, but the existing cases stay at 1.0.
- V-1 (performance) needs a local data generator; the user runs it at hand-over with a script left in the PR notes if required. No step builds a load tool.
- The effective-skills version source is `container.skills.effectiveForAgent` (`skills/service.ts:259`). Confirm it returns `version` (run-executor uses `s.version`, `run-executor.ts:258`).

## Spec feedback (unchanged specs; for specreator)
- None. SF-1..SF-4 were applied in revision 2 (revision log row 2 still says "in-review" while the frontmatter says approved; this is cosmetic).

## Reviewer hand-off
- **Architecture:**
  - The `modules/evals` rings: routes stay thin; services depend on ports wired in `container.ts`; no import of `modules/reviews` internals (the file-diff port is composed in the container).
  - Scoring and alert logic live in pure helpers only.
  - The executor's failure-as-state and the `void…catch` start.
  - Both `contracts/eval.ts` copies are byte-identical, and the client imports them type-only.
  - Client: the shared `components/eval*` stay presentational; data goes through `lib/hooks/evals.ts`.
- **Security-sensitive spots:**
  - `.claude/hooks/pre-push-gate.py`: process execution, input regex, redaction, override log, fail-closed.
  - `server/src/modules/evals/routes.ts`/`service.ts`: workspace scoping on all of IF-1..IF-10; the cross-tenant finding draft; the shared rate limit.
  - `helpers.ts`: diff size bound before parsing; line ranges without loops.
  - `run-executor.ts`: untrusted case diff and PR meta reach the LLM only through the engine's wrapped slots; logs are content-free; reason codes never carry raw provider text.
  - `client/src/components/eval-case-editor/**` and `components/eval/CompareRunsModal`: untrusted diff, PR meta and prompt rendered as text.
  - `server/src/db/seed-eval-cases.ts`: fake secrets only.

## Verification ledger (≤ 8 KB)
- AC-1..AC-9, AC-11 · mechanical scoring, dataset version · `modules/evals/{scoring,dataset-version}.ts` · `cd server && pnpm exec vitest run test/eval-scoring.test.ts`
- AC-5, AC-10, AC-31, AC-44, AC-46(server) · executor: calls, snapshot, errors, logs, null cost · `modules/evals/run-executor.ts` · `pnpm exec vitest run test/eval-run-executor.test.ts`
- AC-12 · eval contracts identical · both `contracts/eval.ts` · `pnpm exec vitest run test/eval-contracts.test.ts`
- AC-15, AC-16, AC-17(IF-1..5), AC-18, AC-19 · case CRUD, validation, draft · `modules/evals/{helpers,service,repository,routes}.ts` · `pnpm exec vitest run test/eval-helpers.test.ts test/eval-cases.it.test.ts`
- AC-13, AC-14, AC-17(IF-6..8), AC-25, AC-28, AC-30, AC-34, AC-35, AC-41, AC-45, AC-47(server) · runs API, dashboard, reaper, cascade · `run-service.ts`, `routes.ts`, `app.ts`, `dashboard-helpers.ts` · `pnpm exec vitest run test/eval-runs.it.test.ts test/eval-dashboard-helpers.test.ts`
- AC-40 · seed ≥ 8 cases, idempotent · `db/seed*.ts` · `pnpm exec vitest run test/eval-seed.it.test.ts`
- AC-43 · gate pass-through · `.claude/hooks/pre-push-gate.py` · `pnpm exec vitest run test/pre-push-gate.test.ts`
- AC-20 · FindingCard action · `FindingCard/**` · `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/FindingCard"`
- AC-21..AC-24, AC-42 · Case Editor · `components/eval-case-editor/**` · `pnpm exec vitest run src/components/eval-case-editor`
- AC-26, AC-27, AC-29, AC-46(client) · Evals tab · `AgentEditor/**/EvalsTab/**`, `lib/hooks/evals.ts` · `pnpm exec vitest run "src/app/agents/[id]" src/lib/hooks/evals.test.tsx`
- AC-32, AC-33 · overview + sidebar · `app/eval/**`, `vendor/ui/nav.ts` · `pnpm exec vitest run src/app/eval`
- AC-36 · agent dashboard page · `app/eval/[agentId]/**` · `pnpm exec vitest run "src/app/eval/[agentId]"`
- AC-37, AC-38, AC-39, AC-47(client) · runs table, compare, trend · `components/eval/**` · `pnpm exec vitest run src/components/eval`
- V-1 · p95 ≤ 300 ms · eval read routes · measurement by the user (Risks)
- V-2 · verify:l06 ≤ 120 s, Docker off and on · `server/package.json` · `cd server && time pnpm verify:l06`
- V-3, V-5, V-6, V-7, V-14 · model and user demos · — · user at hand-over (D-8)
- V-4 · Evals tab demo with a stub/real LLM · client + server · user/main session demo
- V-8, V-15 · gate inspection, deny paths, < 1 s · `pre-push-gate.py`, `.claude/settings.json` · `test/pre-push-gate.test.ts` + inspection
- V-9 · removed vs restored series · `evals/**`, `SKILL.md` · user U1 + after S21: `pnpm eval:repeat skills/unit-testing -n 3 --label restored && pnpm eval:delta removed restored`
- V-10 · PR lists checks; migrations; CI paths · `server-unit.yml`, docs · inspection + `git status --porcelain server/src/db/migrations`
- V-11, V-12, V-13 · a11y keyboard, i18n, lifecycle logs · client, executor · inspection
- FR-067, FR-068 · trial cap 5, threshold 0.8 · `evals/src/repeat.ts`, `unit-testing.cases.ts` · inspection + `cd evals && pnpm typecheck`
- FR-069 · CI path filter · `.github/workflows/server-unit.yml` · inspection
- S1–S22 · per step: see each step's Verify
- C1–C15 · constraints · inspection by plan-verifier/reviewers
- T1, T2, T2b, T3, T3b, T4a, T4b, T5, T6, T7, T8, T9 · reports at `.claude/work/eval-pipeline/reports/<T>.md`
- WC · whole-change · — · server unit + it, `verify:l06`, client, evals, `cmp` of contracts, migrations status, staged `package.json`
- Spec coverage map:
  - FR-001 → AC-15, AC-16 · FR-002..FR-004 → AC-15 · FR-005 → AC-16 · FR-006 → AC-10, AC-28 · FR-007 → AC-20 · FR-008 → AC-19, AC-20 · FR-009 → AC-18, AC-19 · FR-010 → AC-18, AC-21 · FR-011 → AC-21 · FR-012 → AC-19
  - FR-013..FR-015 → AC-22 · FR-016, FR-017 → AC-23 · FR-018 → AC-24 · FR-019 → AC-10, AC-13 · FR-020 → AC-11 · FR-021 → AC-13, AC-45 · FR-022 → AC-10 · FR-023, FR-024 → AC-14 · FR-025 → AC-1..AC-9
  - FR-026 → AC-13, AC-31 · FR-027 → AC-3, AC-6, AC-7, AC-13, AC-46 · FR-028, FR-029 → AC-31 · FR-030 → AC-30 · FR-031 → AC-13, AC-45, AC-47 · FR-032 → AC-13, AC-27 · FR-033 → AC-25
  - FR-034..FR-036 → AC-26 · FR-037 → AC-27 · FR-038 → AC-26, AC-37 · FR-039 → AC-29 · FR-040 → AC-32 · FR-041 → AC-32, AC-33 · FR-042 → AC-32 · FR-043 → AC-34 · FR-044 → AC-36 · FR-045 → AC-35, AC-36 · FR-046 → AC-35 · FR-066 → AC-26, AC-35
  - FR-047 → AC-37 · FR-048 → AC-38, AC-47 · FR-049 → AC-38 · FR-050 → AC-26, AC-38 · FR-051..FR-053 → AC-39 · FR-054 → AC-40 · FR-055 → V-2, V-10 · FR-056 → AC-1, AC-3, AC-5, AC-10, AC-12 · FR-057 → V-7, V-8 · FR-058 → AC-43 · FR-059..FR-061 → V-8 · FR-062..FR-064 → V-9 · FR-065 → AC-41 · FR-067, FR-068 → V-9 · FR-069 → V-10
  - NFR-001 → AC-17 · NFR-002 → AC-42 · NFR-003 → AC-44 · NFR-004 → AC-5, V-14 · NFR-005 → V-1 · NFR-006 → AC-15, AC-32 · NFR-007 → AC-30, AC-31 · NFR-008 → AC-37, V-11 · NFR-009 → V-12 · NFR-010 → AC-44, V-13 · NFR-011 → AC-12, V-10 · NFR-012 → AC-28, AC-41 · NFR-013 → V-2 · NFR-014 → AC-43, V-8, V-15
  - EC-1..EC-4 → AC-19 (EC-3 also AC-20) · EC-5 → AC-10 · EC-6 → AC-28 · EC-7 → AC-14, AC-26 · EC-8..EC-10 → AC-6 · EC-11, EC-12 → AC-8 · EC-13 → AC-9 · EC-14 → AC-31 · EC-15 → AC-30 · EC-16 → AC-14, AC-27 · EC-17 → AC-34 · EC-18, EC-19 → AC-38 · EC-20 → AC-39 · EC-21 → AC-22 · EC-22, EC-23 → AC-15 · EC-24 → AC-42 · EC-25 → AC-47 · EC-26 → AC-46 · EC-27 → V-7, V-8 · EC-28 → V-8 · EC-29 → AC-41 · EC-30 → AC-31
  - AC-1..AC-47 → rows above · V-1..V-15 → rows above

## Context pack (≤ 3 KB)
- **Insights:**
  - server: "Vendored shared copies drifted"; "Editing an applied migration is silently skipped"; "A failed background job becomes an unhandled rejection"; "No transactions anywhere; version bump races"; "5xx leak raw messages".
  - server: "POST with an empty body arrives as null"; "run_traces/LOG_REDACT_PATHS" (no `content`/`diff`/`body`/`text`/`preview` log keys); "buildApp logs a DB warning without Postgres"; "A single LLM call is not one request"; wall-clock flakes → CPU time.
  - server: "Seeded PR #482 has no patches"; 2026-12-20 skip-worktree and eval tables.
  - client: "Runtime value import from @devdigest/shared 500s every page"; "Global mutation error toast double-reports"; "Checkbox had no accessible name"; "Draft lost on tab switch"; "user-event not installed"; "next dev misses new route folders".
- **Constraints:**
  - C1 eval.ts identical in both copies (CLAUDE.md).
  - C2 new migration only; the user applies it (server/AGENTS.md).
  - C3 repos take `workspaceId` (server/AGENTS.md).
  - C4 route schema = shape, codes from the service (spec §9.2).
  - C5 module + container ports (server/AGENTS.md).
  - C6/C7 client hooks, i18n, type-only shared, mirrored limits (client/AGENTS.md).
  - C8 content-free logs (app.ts:54-62).
  - C9 failure is state (server Insights).
  - C10 bound input before parsing; no range loops (spec NFR-006).
  - C11 reviewer-core unchanged.
  - C12 RTL overrides (react-testing-library).
  - C13 constant gate command (FR-059).
  - C14 evals uses pnpm; no model runs by agents (D-8).
  - C15 no commit/push/apply (implement §8).
- **Skills:**
  - server/src/modules → onion-architecture (§4 ports, §5 services, §7 thin routes, §10 cross-module), fastify-best-practices.
  - server/src/db → drizzle-orm-patterns, postgresql-table-design (FK indexes, constraints).
  - contracts → zod, typescript-expert.
  - client/src → frontend-architecture (§2 placement, §5 hooks, §6 data), react-best-practices, next-best-practices.
  - client tests → react-testing-library (DevDigest overrides).
- **Known debt touching these files:**
  - `server/src/modules/**` "whole container" (services take the Container).
  - `server/src/**` "transaction".
  - `server/src/modules/*/routes.ts` "response schema".
  - `server/src/app.ts` "5xx message leak".
  - `reviewer-core/src/grounding.ts` "unbounded range loop" (do not copy it).
  - `client/src/lib/hooks/**` "query key" (new code uses the `evalKeys` factory).
  - `client/src/**` "i18n".
  - `server/src/modules/agents/**` "skill/workspace".
