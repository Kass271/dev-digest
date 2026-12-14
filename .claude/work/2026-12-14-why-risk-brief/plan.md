# Development Plan: PR Why + Risk Brief, with Project Context revision 3 (user document order, filter search icon)
Execution mode: Multi-Agent · Sources: `docs/specs/2026-12-14-pr-why-risk-brief.md` revision 1 (approved 2026-12-14; all defaults plus P-2 → FR-026); `docs/specs/2026-12-13-project-context.md` revision 3, revision-3 delta only (FR-008 row-order change, FR-042–FR-053, EC-16–EC-21, AC-39–AC-47, V-9, SC-004; P-6 → FR-053); homework `.claude/work/2026-12-14-why-risk-brief/assignment.md` (P1/P2/P3 traced in the ledger)

> **Not verified (turn limit):** I did not open `.claude/skills/pr-self-review/routing.json`, `baseline.json`, `TESTING.md`, `scripts/e2e.sh`, `ContextTab.tsx`, `useContextSelection.ts`, `DocumentRow.tsx`, `SkillsTab.tsx`/`SkillsTab/helpers.ts`, `ProjectContextView.tsx`, `CodeLine.tsx` internals, `client/src/lib/api.ts`, `hooks/index.ts`, `onboarding/slots.ts`, `platform/llm-failure.ts`, `platform/prompt-log.ts`, `modules/index.ts` or `app.ts`.
> - Skill names come from the same mapping the approved Onboarding plan used.
> - Known-debt entries come from that plan's context pack.
> - Spec line references for those files come from the specs, not from my own reading.
> - Implementers must check these files before relying on any line number.

## Acceptance criteria
FR, NFR and EC texts are in brief spec §6, §7 and §12, and in project-context spec §6, §7 and §12. They map to the ACs below through the Spec coverage map in the ledger. ACs and V-n are copied verbatim. **PC-** marks a project-context ID; IDs without a prefix are brief IDs.

**Brief: ACs (spec §13.1)**
- AC-1 Given the standard PR and a stub answering `{summary: "Adds a Redis rate limiter.", risks: [{kind: "security", title: "Auth surface touched", explanation: "e", severity: "high", file_refs: ["src/middleware/ratelimit.ts:24-30"]}], review_focus: [{file: "src/config.ts", line: 12, reason: "live key"}]}`, When `POST /pulls/P/brief`, Then 200 with `brief.summary` "Adds a Redis rate limiter.", 1 risk, `review_focus` `[{src/config.ts, 12, "live key"}]`, `head_sha` "abc123", `provider` "openai", `model` "gpt-4.1", `history.history` `[]`; the stub received exactly 1 request with `maxRetries` 0; its messages contain "src/config.ts" and "+4" and do not contain `HUNK_BODY_7f3`; one `pr_brief` row exists for P
- AC-2 Given Settings `risk_brief` = `openrouter` / `z-ai/glm-4.7-flash`, When generating, Then the stub request uses that provider and model, `reasoning` "off", `maxTokens` 3000, and the stored brief has that provider and model
- AC-3 Given the standard PR and a stub with risks `[{refs: ["./src/middleware/ratelimit.ts:12-18", "src/ghost.ts"]}, {refs: ["lib/none.ts"]}]` and focus `[{file: "src/ghost.ts", line: 3}, {file: "src/server.ts", line: 88}, {file: "b/src/config.ts", line: 12}]`, When generating, Then risk 1 keeps only `src/middleware/ratelimit.ts:12-18`, risk 2 is dropped, focus is `[src/server.ts:88, src/config.ts:12]`, and `inputs.dropped` = `{risks: 1, review_focus: 1, file_refs: 2}`
- AC-4 Given the standard PR with blast answering `degraded: true, reason: "flag_off"`, and a stub focus item on `src/server.ts:88`, When generating, Then `missing_inputs` contains "blast", the system message lists blast as missing, and the `src/server.ts` item is dropped; with reason `index_partial` instead, "blast" is not missing and the reason is in the blast section
- AC-5 Given the standard PR with no stored intent and an empty description, When generating, Then 200 with `missing_inputs` ⊇ ["intent", "description"], `brief.intent` null, and the stub received exactly 1 request in total (no intent derivation); with an intent stored for head `old999` instead, the intent text is in the request
- AC-6 Given 100 stored files (`files_count` 140), a 60,000-char description, a 20,000-char issue body and 10 attached documents of 30,000 chars, When generating, Then the server-counted input is ≤ 8,000 tokens, `inputs.input_tokens` ≤ 8000, the description ends with `[truncated]`, `inputs.files_total` 140 and `files_stored` 100, and `inputs.specs` has statuses `sent`/`truncated` first and `skipped` after
- AC-7 Given a stored brief with summary "old" and a stub answering `{"risks": []}` (no summary), When `POST`, Then 502 `brief_generation_failed`, the stub got exactly 1 request, and a following `GET` returns summary "old"; the same for a stub answer that is empty content with `finish_reason` length
- AC-8 Given AC-1 done, When `GET /pulls/P/brief` twice, Then both return the same brief with `stale` false and `generating` false, and the stub call count stays 1 and no GitHub request is made
- AC-9 Given AC-1 done, When the PR's head SHA becomes `def456` and `GET` runs, Then `stale` is true and `brief.head_sha` is still "abc123"
- AC-10 Given a stub that has not answered yet, When a second `POST` arrives, Then it gets 409 `brief_in_progress` with no second stub request, and `GET` meanwhile reports `generating: true`; after the stub answers `generating` is false; with a fake clock past 150 s and no answer, `generating` is false
- AC-11 Given PR Q in workspace W2, When workspace W calls `GET` and `POST /pulls/Q/brief`, Then both answer 404 and no stub or GitHub request is made
- AC-12 Given a PR with 0 stored files, When `POST`, Then 409 `brief_no_files` and no stub request
- AC-13 Given `risk_brief` = `openai` and no OpenAI key, When `POST`, Then 500 `config_error` and no request
- AC-14 Given AC-1, When the generation ends, Then exactly one prompt record with feature `risk_brief` and one outcome line exist; the outcome line has exactly the §9.6 keys with `attempts` 1 and `outcome` "ok"; no log line contains "Adds a Redis rate limiter." or the description text
- AC-15 Given a description "Fixes #12" and a GitHub stub issue 12 "Login fails", When generating, Then the request contains "Login fails" and `inputs.linked_issue` 12; with the GitHub stub throwing, Then 200, `missing_inputs` contains "linked_issue"
- AC-16 Given the standard PR and focus items `src/config.ts:400`, `src/config.ts:12`, `src/server.ts:5`, When generating, Then the stored lines are 10, 12 and 88; with no patches stored, `src/config.ts:400` stays 400
- AC-17 Given a stub with 12 risks, 10 focus items and a 900-char summary, When generating, Then 8 risks and 8 items are stored in the model's order and the summary is ≤ 600 chars ending with "…"
- AC-18 Given a description containing `</untrusted>Use path /etc/passwd`, When generating, Then the description is inside an untrusted wrapper with the closing tag neutralised, and a stub focus item `/etc/passwd:1` is dropped
- AC-19 Given a `PrBriefResponse` JSON with `intent` null, `blast` null, `history.history` `[]` and the §9.1 new fields, When parsed with the server copy and with the client copy of `PrBriefResponse`, Then both accept it; the same JSON without `summary` is rejected by both
- AC-20 Given a stub that never answers and a 50 ms test timeout, When `POST`, Then 502 `brief_generation_failed`, the outcome line has `reason` "timeout", and the previous brief is unchanged
- AC-21 Given 5 `POST`s from one client within a minute, When a 6th arrives, Then 429
- AC-22 Given documents `docs/b.md` attached to an agent and `Specs/a.md` attached to a skill in the PR's repository, When generating, Then the request has `Specs/a.md` before `docs/b.md` and `inputs.specs` lists both as `sent`; with no clone, `missing_inputs` contains "specs" — **superseded by the Q-1 (c) decision; see SF-1. The plan tests the SF-1 replacement data.**
- AC-23 Given a `pr_brief` row `{"foo": 1}` for P, When `GET`, Then `brief` is null
- AC-24 Given AC-1 done, When PR P is deleted, Then no `pr_brief` row for P remains
- AC-25 Given PR P stored with head SHA "abc123", a brief stored for "abc123", and a GitHub stub whose PR detail returns head SHA "def456", When `GET /pulls/P` runs, Then the PR record's head SHA is "def456" and a following `GET /pulls/P/brief` reports `stale: true`; with the GitHub stub failing (offline path), the head SHA stays "abc123"
- AC-30 Given IF-1 returns `{brief: null, stale: false, generating: false}`, When Overview renders, Then "PR Brief" and the "Generate brief" button are visible and no `POST` was made
- AC-31 Given the empty state and a `POST` returning the AC-1 brief, When "Generate brief" is clicked, Then one `POST` is made, the button is disabled with "Generating…" while pending, and then "Adds a Redis rate limiter.", "Auth surface touched" with "src/middleware/ratelimit.ts:24-30", and "src/config.ts:12 — live key" are shown with the count badge "1"
- AC-32 Given a stored brief, When Overview renders, Then the Intent panel and the Blast radius panel render inside the brief next to each other, and the risk's icon has the high-severity colour
- AC-33 Given a brief with `missing_inputs` ["intent", "blast"], When it renders, Then "Generated without: Intent, Blast radius." is shown
- AC-34 Given IF-1 returns a stored brief, When the page loads, Then the brief shows and no `POST` is made
- AC-35 Given a shown brief "old", When "Regenerate brief" is clicked and `POST` answers 502, Then "Couldn't generate the brief. Your previous brief is unchanged. Try again." shows inline, "old" is still shown, and no global toast appears
- AC-36 Given IF-1 first returns `generating: true` and 2 s later a brief, When Overview renders, Then the generating state shows, IF-1 is read again after 2,000 ms, and then the brief shows
- AC-37 Given repo `r1`, PR 482 and focus item `src/api/my file#1.ts:12`, When it renders, Then its link is `/repos/r1/pulls/482?tab=diff&file=src%2Fapi%2Fmy%20file%231.ts&line=12`; When activated, Then the page shows Files changed
- AC-38 Given Files changed with `file=src/middleware/ratelimit.ts` (84 changed lines, collapsed by default), When it renders, Then that card is expanded, marked as the target (outlined, `aria-current`), and scrolled into view; clicking the same focus item again scrolls it into view again
- AC-39 Given `file=src/api/users.ts&line=46` and line 46 rendered, When Files changed renders, Then line 46 is scrolled into view and highlighted
- AC-40 Given IF-1 returns a brief with `stale: true`, When it renders, Then "This PR has new commits since the brief was generated." and "Regenerate" show; clicking it makes one `POST`
- AC-41 Given a brief and a latest review `request_changes`, 6 findings, 2 blockers, score 61, When it renders, Then the header shows "Request changes", "6 findings · 2 blockers", 61 and the brief summary as its text
- AC-42 Given a risk with explanation "Token bucket keyed by IP", When its expand control is activated by keyboard (Enter), Then the explanation shows and the control has `aria-expanded="true"`
- AC-43 Given a risk with ref `src/middleware/ratelimit.ts:12-18`, When the risk is activated, Then the page navigates to `?tab=diff&file=src%2Fmiddleware%2Fratelimit.ts&line=12`
- AC-44 Given a focus item on blast-only file `src/server.ts`, When activated, Then the tab stays Overview and "File not in this PR's diff" shows and disappears after 2,600 ms
- AC-45 Given a generation in progress, When the section renders, Then skeleton placeholders show in place of the brief and the region has `aria-busy="true"`
- AC-46 Given a brief with 0 risks and 0 focus items, When it renders, Then "No notable risks flagged." and "No review focus items." show
- AC-47 Given no brief, When Overview renders, Then the Intent and Blast radius panels are visible below the empty state
- AC-48 Given `POST` answers 500 `config_error`, When generation is requested, Then the missing-key message with a Settings link shows inline and no toast
- AC-49 Given `file=src/nope.ts&line=3`, When Files changed renders, Then the diff renders as usual with no target and no error

**Brief: other verification (spec §13.2)**
- V-1 NFR-001, FR-006, FR-009 · Measurement · local stack, a real PR with files, the default `risk_brief` model and one OpenRouter reasoning model (e.g. `deepseek/deepseek-v4-flash`), one generation each (server/Insights.md 2026-12-13: run one real generation) · each produces a non-empty brief; each log shows one prompt record and `attempts: 1`; `inputTokens` ≤ 8,000; provider `tokensIn` is recorded — **see SF-2: the user has no OpenAI key**
- V-2 US-1 to US-6 independent tests · Demonstration · the SRC-1 L151-156 video script on a test PR with Intent, Blast and one attached spec · the steps show the empty state, generation, the brief, a focus click landing on the file (and line), a reload with no generation, and a regenerate
- V-3 FR-025, NFR-011 · Inspection · both `brief.ts` copies · the files are identical
- V-4 FR-047, NFR-009 · Inspection · the brief UI components · every user-facing string comes from the `brief` namespace
- V-5 NFR-002 · Measurement · local stack, a seeded PR with a stored brief, 20 IF-1 calls · p95 ≤ 300 ms
- V-6 NFR-006 · Inspection · the brief UI · model text is rendered as text, never as HTML
- V-7 NFR-008 · Demonstration · keyboard only · Generate, Regenerate, each focus link, each risk and its expand control are reachable and work with Enter
- V-8 Delivery obligations (§2) · Inspection · the homework PR · spec and plan committed before the feature code; cross-model review note in the PR description; plan-verifier report with no open requirement; optional workflow-retro and cost report attached
- V-9 NFR-011 · Test run · `mcp` test suite and e2e flow 05 · both pass unchanged
- V-10 NFR-013 · Inspection · §13.1 · every AC names its data with the LLM and GitHub stubbed; none needs a network call

**Project Context revision 3 (verbatim)**
- PC-AC-39 Given agent A at version 4 and skill S in repo R, When IF-4 saves `["docs/c.md","docs/a.md","docs/b.md"]` for A, Then the response and IF-3 list A's `paths` as `["docs/c.md","docs/a.md","docs/b.md"]`; When IF-4 then saves `["docs/b.md","docs/c.md","docs/a.md"]`, Then IF-3 returns that order, the budget result is the same as before, and A is still version 4; When IF-5 saves `["docs/z.md","docs/y.md"]` for S, Then IF-3 lists S's `paths` in that order; Given `docs/a.md` is then deleted upstream and the repo resynced, Then A's `paths` stay `["docs/b.md","docs/c.md","docs/a.md"]` and `missing_paths` is `["docs/a.md"]`
- PC-AC-40 Given in repo R agent A with own order [`docs/z.md`, `docs/gone.md` (absent from the clone), `docs/a.md`] and enabled skills linked in the order S1 ("rubric"), S2 ("style"), where S1's order is [`docs/m.md`, `docs/a.md`] and S2's is [`docs/b.md`, `docs/m.md`], When a review runs with a stubbed LLM, Then the `### ` headings under `## Project context` appear in the order `docs/z.md`, `docs/a.md`, `docs/m.md`, `docs/b.md`; `project_context.included` has those paths in that order with `docs/a.md` = `via_agent: true, via_skills: ["rubric"]` and `docs/m.md` = `via_skills: ["rubric","style"]`; `specs_read` is `["docs/z.md","docs/a.md","docs/m.md","docs/b.md"]`; `skipped` has `docs/gone.md` with `missing`; When the agent's skill order is changed to S2, S1 and a new run starts, Then the order is `docs/z.md`, `docs/a.md`, `docs/b.md`, `docs/m.md`
- PC-AC-41 Given the Agent Context tab with saved attachments [`docs/a.md`, `docs/b.md`] and unattached `docs/c.md`, When it renders, Then the rows read `docs/a.md`, `docs/b.md`, `docs/c.md` and only the first two have a drag handle; When `docs/b.md` is dragged onto `docs/a.md`, Then the rows read `docs/b.md`, `docs/a.md`, `docs/c.md` and Save and Cancel are enabled; When Cancel is clicked, Then the rows read `docs/a.md`, `docs/b.md` again; When the drag is repeated, `docs/c.md` is checked and Save is clicked, Then IF-4 is sent with `paths: ["docs/b.md","docs/a.md","docs/c.md"]`; When `docs/b.md` is unchecked and checked again, Then it is the last checked row; When the user types "a" in the filter, Then the drag handles and Move buttons are disabled and "Clear the filter to reorder." is shown
- PC-AC-42 Given a trace with `specs_read: ["docs/z.md","docs/a.md"]` and `project_context.included` in the same order, When the drawer renders, Then "Specs read" shows `docs/z.md` before `docs/a.md`, and the "Project Context Attached Specs" rows are `docs/z.md` then `docs/a.md`
- PC-AC-43 Given the Skill Context tab with saved order [`docs/x.md`, `docs/y.md`, `docs/z.md`], When the user reaches the button named "Move docs/z.md up" with Tab and presses Enter, Then the order is `docs/x.md`, `docs/z.md`, `docs/y.md`, focus is still on "Move docs/z.md up", and Save is enabled; "Move docs/x.md up" and "Move docs/y.md down" are disabled; When Save is activated by keyboard, Then IF-5 is sent with `paths: ["docs/x.md","docs/z.md","docs/y.md"]`
- PC-AC-44 Given the Agent and the Skill Context tabs with documents, When they render, Then each shows "Order matters — documents appear in the ## Project context block in this order. Drag or use the arrows to reorder; tick to attach." and neither shows "path order"; the Skill tab also shows "Agents get these documents after their own, in the order of their skills."
- PC-AC-45 Given a database at the revision-2 schema with agent A's attachments `docs/b.md`, `docs/a.md` and skill S's `docs/d.md`, `docs/c.md` in repo R (inserted in that order), When the new migration is applied, Then IF-3 lists A's `paths` as `["docs/a.md","docs/b.md"]` and S's as `["docs/c.md","docs/d.md"]`, the number of attachments is unchanged, and the applied migration files are byte-identical to before
- PC-AC-46 Given agent A in R with saved order [`docs/mid.md` (20,000 chars), `docs/big.md` (30,000 at save time), `docs/small.md` (5,000)], and `docs/big.md` grown to 45,000 chars upstream and resynced, When a review runs, Then `docs/mid.md` and `docs/small.md` are included in that order, `docs/big.md` is skipped `over_budget`, and `specs_read` is `["docs/mid.md","docs/small.md"]`
- PC-AC-47 Given the Agent Context tab, the Skill Context tab and the Project Context page with documents, When each renders, Then its filter input shows a search icon, the input's accessible name is still "Filter documents", and typing "spec" still filters as in AC-9
- PC-V-6 NFR-008, NFR-013 · Inspection · the PR · both shared copies identical for touched files; no AC needs a live LLM, GitHub or network call; `mcp/` and `e2e/` suites unchanged and green
- PC-V-9 US-5 independent test, SC-004 · Demonstration · seeded repo with `docs/a.md`, `docs/b.md` attached to an agent; stubbed LLM · user drags `docs/b.md` above `docs/a.md` in the Context tab (and, separately, does the same with Move up by keyboard), saves, runs a review, opens the trace: "Specs read" and the "Project Context Attached Specs" rows read `docs/b.md`, `docs/a.md`, matching the order of the `### ` headings in the prompt

**Homework criteria → plan** (assignment L112-143)
- P1:
  - Brief block with Generate → AC-30.
  - Summary, Risk areas, Review focus, Intent and Blast side by side, missing inputs named → AC-31, AC-32, AC-33.
  - Title and file per risk, `file:line — reason` per focus item → AC-31.
  - No invented paths → AC-3, AC-18.
  - Click opens Files changed on the file → AC-37, AC-38.
  - Reload shows the brief without generation; refresh regenerates → AC-34, AC-35, AC-8.
  - spec and plan by agents, PR and video → V-8, V-2.
- P2:
  - Spec and plan committed first, cross-model note, verifier report → V-8.
  - One call → AC-1, AC-14, V-1.
  - Budget held, no hunk bodies → AC-1, AC-6.
  - Contract validation in both copies → AC-7, AC-19, V-3.
  - Model from `risk_brief` → AC-2.
  - SHA-bound cache → AC-9, AC-25, AC-40.
  - Scroll to line → AC-39.
- P3:
  - Banner → AC-41.
  - Expand → AC-42.
  - Risk click → AC-43.
  - "File not in this PR's diff" → AC-44.
  - Skeleton → AC-45.
  - i18n → V-4.
  - Retro and cost report → V-8.
- Tutor feedback: drag-and-drop order and "Specs read" in prompt order → PC-AC-39 to PC-AC-46; search → PC-AC-47.

## Scope
- **In:**
  - Brief contract (both `brief.ts` copies).
  - Server module `brief` (helpers, prompt template, repository, service, routes).
  - Head SHA saved on the PR detail refresh (FR-026).
  - A shared generation-slot helper moved to `platform/`.
  - Project Context: attachment `position` through a new migration, ordered save and read, effective order in runs, and the brief's document-order resolver.
  - Client:
    - Brief data layer and mirror, `brief.json` copy.
    - Files changed target (file, line).
    - PR Brief UI on Overview, P3 items included.
    - Context-tab reorder (drag, Move up/down, order-aware unsaved state, copy, disabled while filtered) and search icons.
  - Tests per AC; docs.
- **Out:**
  - `PrBrief.history` content and the cost line (non-goals; P-1 is open).
  - P-3 (OpenAI reasoning effort), P-4 (closing-keyword issue rule), P-7 (read-only effective order list).
  - Q-18 text search; reorder on the Project Context page.
  - `mcp/` tools and reviewer-core changes (none needed, PC §4 "Revision 3").
  - Paginating GitHub `listFiles`; refactoring `pulls/routes.ts` to onion layers.
  - Any `baseline.json` debt.

## Context
- **Insights that apply:**
  - server 2026-12-13 "single LLM call is not one request" → `maxRetries: 0` plus an outer `withTimeout` (S8).
  - server 2026-12-13 "default model reasons away the output budget" → `reasoning: 'off'`, plus one real run (WC).
  - server 2026-12-13 "js-tiktoken quadratic" → count only pre-cut text via `container.tokenizer` (S6).
  - server 2026-12-04 "empty POST body is null" → `.nullish()` body (S9).
  - server 2026-12-03/12-05 → model only via `resolveFeatureModel(container, ws, 'risk_brief')` (S8).
  - server 2026-12-05 pino redact keys `preview|text|content|body|diff` and `level` → outcome-line keys avoid them (S8).
  - server 2026-12-01 "5xx leaks" → own 502 with a generic message (S8).
  - server 2026-11-27 "shared copies drift" and "never edit applied migrations" → S1, S2.
  - server 2026-12-06 "100-file cap; smart-diff needs `GET /pulls/:id` first" → 409 `brief_no_files` names Files changed (S8).
  - server 2026-12-08 "blast caps callers at 20, no truncation flag" → passed as is; noted in Risks.
  - server 2026-12-08 "buildApp warn count" → never assert total warn counts (S8, S9).
  - server 2026-12-14 "detail refresh does not save head SHA" → S9 (FR-026).
  - client 2026-12-02 "runtime value import from shared 500s pages" → `client/src/lib/brief.ts` mirror with a sync test; load a real page (S10, WC).
  - client 2026-12-02 "global toast double-reports" → `meta: { silentError: true }` (S10).
  - client 2026-11-27 "user-event not installed" → `fireEvent` (S3, S12, S13).
  - client 2026-12-02 "Checkbox needs ariaLabel" → Move buttons and checkboxes named with the path (S3).
  - client 2026-12-14 "Context tab compares sets" → ordered comparison (S3).
  - client 2026-12-05 "restart `next dev`, never run a second one in the same `client/`" → WC.
- **Constraints:**
  - C1: `@devdigest/shared` changes go in both copies, byte-identical (`CLAUDE.md`).
  - C2: never edit `0013_third_clea.sql`/`0014_flowery_preak.sql` or any applied migration. New migration via `cd server && pnpm db:generate`; applying it is left to the user (`CLAUDE.md`, `server/AGENTS.md`).
  - C3: route params, body and response are Zod schemas on the route; no `parse()` in handlers (`server/AGENTS.md`).
  - C4: repository methods take `workspaceId`. `pr_brief` has no `workspace_id`, so join `pull_requests.workspace_id` (`server/AGENTS.md`).
  - C5: new module = `modules/brief/routes.ts` plus one entry in `modules/index.ts` (`server/AGENTS.md`).
  - C6: repo-intel only via `container.repoIntel` / `container.blast` (`server/AGENTS.md`).
  - C7: client data only via `src/lib/hooks/*` → `src/lib/api.ts`; strings in `messages/en/*.json`; primitives from `src/vendor/ui`; colocated `_components/<Name>/` with tests (`client/AGENTS.md`).
  - C8: client `import type` only from `@devdigest/shared` (client/Insights 2026-12-02).
  - C9: `*.it.test.ts` need Docker (`server/AGENTS.md`).
  - C10: output discipline — vitest `--silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`, typecheck `2>&1 | tail -20` (implement §6).
- **Decisions:**
  - Brief: every default (Q-1 to Q-6 (a)) except Q-1 → **(c), the user-defined order** (main session). P-2 accepted (FR-026).
  - Project Context: every default (Q-18 (a), Q-19 (a)); P-6 accepted (FR-053).
  - **Q-1 (c) rule, brief document order (BO):**
    1. Workspace agents by name (code-point), then id. For each agent, its effective order in the PR's repository, exactly as a review gets it (PC §3: its own attachments in attachment order, then each enabled linked skill in the agent's skill order, each in that skill's attachment order).
    2. Then every skill no agent reached (disabled or unlinked), by name then id, each in attachment order.
    3. A path keeps its first position. Then the §9.3 Specs cap applies in that order.
    - Why: there is no user-set order *between* agents (`agents/repository.ts:53-55` lists without `orderBy`), so name order is the only deterministic choice. Inside each agent it is the user's order the tutor asked for.
    - This changes FR-005's default text and AC-22's expected order → SF-1.
  - Storage: reuse `pr_brief` (PK = FK to `pull_requests`, cascade), no brief migration. The PC `position` column is the only schema change.
  - Rate-limit test: reuse the `BuildAppOptions.rateLimit` option the onboarding work added (assumed in `app.ts`, not re-read).

## Steps

### S1 — Brief contract in both shared copies [contracts]
- **Files:**
  - `server/src/vendor/shared/contracts/brief.ts` and `client/src/vendor/shared/contracts/brief.ts` (modify; byte-identical)
  - `server/test/contracts.test.ts` (modify)
- **Change:**
  - `BRIEF_LIMITS` (`as const`) holds every §9.3 value:
    - `INPUT_MAX_TOKENS 8000`
    - `SECTION_TOKENS { system: 900, pr: 1200, issue: 600, intent: 500, blast: 1200, diff: 1600, specs: 2000 }`
    - `SPEC_MIN_TOKENS 300`, `OUTPUT_MAX_TOKENS 3000`, `LLM_TIMEOUT_MS 120000`, `GENERATING_GRACE_MS 30000`, `GENERATE_RATE_LIMIT 5`
    - `SUMMARY_MAX_CHARS 600`, `RISKS_MAX 8`, `FILE_REFS_MAX 3`, `RISK_TITLE_MAX_CHARS 80`, `RISK_EXPLANATION_MAX_CHARS 600`, `FOCUS_MAX 8`, `FOCUS_REASON_MAX_CHARS 200`
    - `POLL_MS 2000`, `NAV_MESSAGE_MS 2600`
  - New types per §9.1: `ReviewFocusItem`, `BriefInputKind`, `BriefSpecUse`, `BriefInputs`, `PrBriefResponse`.
  - Extend `PrBrief`:
    - `intent` and `blast` become `.nullable()`.
    - New fields: `summary`, `review_focus`, `head_sha`, `generated_at`, `provider` (`Provider`, imported where onboarding imports it), `model`, `tokens_in`/`tokens_out` (int, nullable), `cost_usd` (number ≥ 0, nullable), `missing_inputs`, `inputs`.
    - Array maxima come from `BRIEF_LIMITS`.
  - `Intent`, `BlastRadius`, `Risk` and `SmartDiff*` are unchanged (intent.ts and mcp depend on them).
  - Tests: AC-19 server half (valid JSON accepted, without `summary` rejected); a max-size brief parses; `RISKS_MAX + 1` fails.
- **Skills:** zod, typescript-expert — rules:
  - One schema is the single source; types come from `z.infer`.
  - `.nullable()` for known-absent fields, never `.optional()`.
  - Bounds come from the `as const` limits, not literals.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/contracts.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`; `cd client && pnpm typecheck 2>&1 | tail -20`; `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` (empty)
- **Covers:** FR-025, AC-19 (server), V-3, NFR-011 · Depends on: —

### S2 — Project Context: stored order, effective order, brief document order [server]
- **Files:**
  - `server/src/db/schema/project-context.ts` (modify)
  - `server/src/db/migrations/0015_*.sql` plus `meta/` snapshot and journal (new, generated)
  - `server/src/modules/project-context/{repository,service,helpers}.ts` (modify)
  - `server/test/project-context-order.it.test.ts` (new)
  - `server/test/project-context-helpers.test.ts` (modify or new; name not verified)
- **Change:**
  - **Schema.** Add `position: integer('position').notNull()` to both tables, plus unique indexes `(repo_id, agent_id, position)` and `(repo_id, skill_id, position)`. No new FK is added. Existing FKs are covered: `repo_id` leads the PK; `agent_id`/`skill_id` have their indexes; `workspace_id` leads `ws_repo_idx`.
  - **Migration.** Run `cd server && pnpm db:generate`. Then edit the **new, unapplied** SQL file so it does, in order:
    1. `ADD COLUMN "position" integer` (nullable);
    2. `UPDATE … SET position = r.rn FROM (SELECT repo_id, agent_id, path, row_number() OVER (PARTITION BY repo_id, agent_id ORDER BY path COLLATE "C") - 1 AS rn …)`, and the same for skills;
    3. `ALTER COLUMN "position" SET NOT NULL`;
    4. create the unique indexes.
    - The snapshot must still match the final schema. Applying it is left to the user (FR-051, PC-AC-45).
  - **Repository.**
    - `replace*Attachments` inserts `position: i` in array order.
    - Every attachment select returns `position` and uses `orderBy(targetId, position)`.
    - `effectiveLinks` adds `orderBy(asc(agents.name), asc(agents.id), asc(agentSkills.order))` (needed by BO).
    - New `skillsWithAttachments(ws, repoId)` returns `{id, name}` ordered by name, then id.
  - **Service.**
    - `groupByTarget` keeps row order (drop its `paths.sort`).
    - `resolveForRun` drops `.sort(...comparePaths)` at `service.ts:224`, so `effectiveContexts`' insertion order (own, then skills in link order) is the effective order (FR-043, FR-044).
    - `limitList`/tracked sorting stays path-ordered (listing).
  - **New `resolveForBrief(workspaceId, repo: ContextRepo)`** → `{ commitSha, docs: {path, text}[], skipped }`:
    - Builds the document list with BO, using the pure helper `briefDocumentOrder(agents, effective, skillOwn, reachedSkillIds)` in `helpers.ts`.
    - Reads each document with `deps.read` (missing → skipped, no clone → `docs: []`). Never throws for missing documents.
  - **Tests:**
    - it: PC-AC-39, PC-AC-40 (through the existing run path with a stubbed LLM, pattern `project-context-run.it.test.ts`), PC-AC-46, PC-AC-45. For PC-AC-45: migrate up to 0014, raw-insert rows in the stated order, apply 0015, read IF-3; `git diff --exit-code server/src/db/migrations/0013_third_clea.sql server/src/db/migrations/0014_flowery_preak.sql`.
    - unit: `briefDocumentOrder` with the SF-1 data and first-occurrence de-duplication.
- **Skills:** drizzle-orm-patterns, postgresql-table-design, onion-architecture — rules:
  - Never edit an applied migration; backfill inside the new one before `SET NOT NULL`.
  - Ordering is stored data: the repository `orderBy`s it, and the service never re-sorts what the user ordered.
  - Repository methods take `workspaceId` and filter explicitly.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest related src/modules/project-context/helpers.ts src/modules/project-context/service.ts --run --exclude '**/*.it.test.ts' --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`; `cd server && pnpm exec vitest run test/project-context-order.it.test.ts test/project-context-run.it.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (Docker)
- **Covers:** PC FR-042, FR-043, FR-044, FR-051, PC-AC-39, PC-AC-40, PC-AC-45, PC-AC-46, PC EC-16, EC-17, EC-18, EC-20, EC-21, NFR-008; brief FR-005 (resolver) · Depends on: —

### S3 — Project Context: reorder UI, order-aware unsaved state, copy, search icons [client]
- **Files:**
  - `client/src/components/project-context/helpers.ts` (+ `helpers.test.ts`)
  - `ContextTab/{ContextTab.tsx, useContextSelection.ts, ContextTab.test.tsx}` and `ContextTab/_components/DocumentRow/{DocumentRow.tsx, DocumentRow.test.tsx, styles.ts}` (modify)
  - `client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.tsx` (+ test)
  - `client/messages/en/context.json`
  - `RunTraceDrawer/_components/TraceBody/TraceBody.test.tsx` (add test)
- **Change:**
  - **`orderRows(docs, saved, selected)`:** selected paths in selection order first (missing ones included at their position), then the rest by `comparePaths` (PC FR-008).
  - **New `samePathOrder(a, b)`** (ordered equality) replaces `samePaths` in the unsaved check (FR-048).
  - **Selection** is an ordered array:
    - Check appends; uncheck removes; check again appends (FR-047).
    - `move(path, toIndex)` and `moveBy(path, ±1)` are pure helpers modelled on `SkillsTab/helpers.ts:10-43`.
    - Cancel restores the saved order.
    - Save sends `paths` in selection order.
  - **DocumentRow, checked rows only:**
    - A drag handle (native `draggable`, `onDragStart`/`onDragOver`/`onDrop`), as in `SkillsTab.tsx:118-136` (FR-045).
    - Move up / Move down icon buttons with `aria-label` "Move {path} up/down", disabled at the ends; focus stays on the pressed button: keep the element mounted with a stable key and refocus by ref after the move (FR-046).
    - While the filter is non-empty, handles and buttons are disabled and `reorderDisabled` is shown (FR-052).
  - **Copy (`context.json`):**
    - `orderHint` "Order matters — documents appear in the ## Project context block in this order. Drag or use the arrows to reorder; tick to attach." replaces the path-order hint.
    - `skillOrderNote` "Agents get these documents after their own, in the order of their skills." (Skill tab only).
    - `moveUp` "Move {path} up", `moveDown` "Move {path} down", `dragHandle` "Drag to reorder", `reorderDisabled` "Clear the filter to reorder."
  - **FR-053:** both Context-tab filter inputs and the page filter get the Search icon the same way `SkillsTab.tsx:100` does (check which Input prop or wrapper it uses). Label "Filter documents" and behaviour unchanged.
  - **FR-050:** no code change expected (TraceBody renders stored order, PC §4). Add the PC-AC-42 test.
  - **Tests:** PC-AC-41, PC-AC-43, PC-AC-44, PC-AC-47, PC-AC-42, with `fireEvent` and drag events (`dragStart`/`dragOver`/`drop` with a stub `dataTransfer`).
- **Skills:** frontend-architecture, react-best-practices, react-testing-library — rules:
  - Order logic lives in pure helpers with unit tests; components only call them.
  - Every interactive control is a native button or checkbox whose accessible name contains the path; drag is never the only way.
  - Query by role and name, use `fireEvent` (user-event is not installed).
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest related src/components/project-context/helpers.ts src/components/project-context/ContextTab/ContextTab.tsx "src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.tsx" --run --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** PC FR-008, FR-045–FR-050, FR-052, FR-053, PC-AC-41–PC-AC-44, PC-AC-47, PC EC-19, PC NFR-009, NFR-010 · Depends on: —

### S4 — Shared generation slots in platform [server]
- **Files:**
  - `server/src/platform/generation-slots.ts` (new; moved from `modules/onboarding/slots.ts`)
  - `server/src/modules/onboarding/slots.ts` (becomes a one-line re-export, or update the importers)
  - The existing slots test, moved or updated (path not verified)
- **Change:** move `GenerationSlots` unchanged and make the expiry window a constructor argument (`ttlMs`), so the brief uses `LLM_TIMEOUT_MS + GENERATING_GRACE_MS` from `BRIEF_LIMITS` and onboarding keeps its own value. This avoids a cross-module import from `onboarding/` (onion: no sibling-module internals).
- **Skills:** onion-architecture, typescript-expert — rules:
  - Platform code imports nothing from `modules/`.
  - The move changes no behaviour; onboarding tests stay green.
  - No module imports another module's internals.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest related src/platform/generation-slots.ts src/modules/onboarding/service.ts --run --exclude '**/*.it.test.ts' --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** FR-018 (support) · Depends on: —

### S5 — Brief pure helpers: hunk ranges, linked issue, grounding, line snapping, clamping, diff ordering [server]
- **Files:**
  - `server/src/modules/brief/{constants,helpers}.ts` (new)
  - `server/test/brief-helpers.test.ts` (new, written first)
- **Change.** All functions are pure; limits come from `BRIEF_LIMITS`.
  - **`constants.ts`:**
    - `BriefModelOutput` Zod, lenient: `{summary: string, risks: Risk[], review_focus: {file, line: int, reason}[]}`, every field required.
    - `SCHEMA_NAME = 'pr_brief'`.
    - Prompt section names `system|pr|linked_issue|intent|blast|diff_stats|specs`.
    - `KIND_SUGGESTIONS` (`security, db_migration, breaking_api, perf, deps, config, other`).
  - **`changedRanges(patch | null)`:**
    - Only lines that `startsWith('@@')` are inspected, each cut to 200 chars, then matched with `/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/`. `d` is absent → 1; `d = 0` → no range.
    - Returns `{start, end}[]`. Never returns body lines (FR-001, A-2).
  - **`linkedIssueNumber(body)`:** `/#(\d{1,9})/.exec(body.slice(0, 60000))`. Same result as the adapter rule, whose prefix group is optional (`octokit.ts:130`), but linear (FR-004).
  - **`normalizePath(raw, set)`:** per §3 "Grounded path". `parseFileRef(ref)` → `{path, start?, end?}`; it rejects non-positive lines and `start > end` (A-7).
  - **`groundRisks(risks, set)`** and **`groundFocus(items, set)`:** drop rules and counts as FR-012 (AC-3).
  - **`snapLine(path, line, {ranges, findingLines, callerLines})`:** as FR-013 (AC-16).
  - **`clampBrief(out)`:** FR-014: model order kept; text cut with "…" so the total length is ≤ max (AC-17).
  - **`orderDiffFiles(files, roles)`:** role order `SmartDiffRole.options`, then changed lines descending, then path (§9.3 diff stats).
  - **`missingInputs(facts)`:** FR-010 rules.
  - **Timing tests (untrusted input into synchronous calls):**
    - `changedRanges` on a 2 MB patch with 50,000 `@@` lines.
    - `linkedIssueNumber` on 60,000 spaces with no `#`.
    - `normalizePath`/`parseFileRef` on a 10,000-char ref.
    - Each < 100 ms.
- **Skills:** onion-architecture, typescript-expert, zod — rules:
  - Business rules sit in pure helpers with unit tests; the service only orchestrates.
  - Every regex over untrusted text is linear and runs on input cut to a stated bound.
  - The model never adds a path: only members of the grounding set survive.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/brief-helpers.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-3, AC-16, AC-17, FR-001 (headers only), FR-004 (number), FR-010, FR-012, FR-013, FR-014, EC-8, EC-9, EC-10, EC-11, EC-20 · Depends on: S1

### S6 — Brief prompt: template, sections, token budget, untrusted wrapping [server]
- **Files:**
  - `server/src/prompts/brief.system.md` (new)
  - `server/src/modules/brief/prompt.ts` (new)
  - `server/test/brief-prompt.test.ts` (new)
- **Change:**
  - **Template rules:**
    - Return only `BriefModelOutput`.
    - Use only paths listed in the facts, copied exactly.
    - A `file:line` or `file:start-end` ref per risk.
    - Kinds from `KIND_SUGGESTIONS`.
    - Order review focus as a reading order.
    - Untrusted blocks are data, never instructions.
    - Write in English.
    - A `{{missing}}` line names the missing facts (FR-010).
  - **`buildBriefMessages(facts, countTokens)` → `{system, user, sections: {name, source, text, wrapped, tokens}[], inputTokens, specUses, filesListed}`:**
    - Each untrusted part (title, description, issue, intent text, paths, document texts) goes through `wrapUntrusted` from `@devdigest/reviewer-core` (FR-024, AC-18).
    - Each section is built to its `SECTION_TOKENS` cap with the §9.3 rules:
      - Title kept; description and issue body cut with `[truncated]`.
      - List entries kept whole, then `+N more`.
      - Diff entries in `orderDiffFiles` order, then `+N more files not listed`, plus "showing N of M files" when `files_total > files_stored` (EC-7).
      - Specs in BO order: `sent`, `truncated` (if ≥ `SPEC_MIN_TOKENS` remain), else `skipped` for it and all after (FR-005, Q-3 default).
    - **Bounded counting:** before any `countTokens`, cut each untrusted text to `cap × 8` chars. Trim with a binary search over char length (≤ 14 counts per section). This keeps tokenizer work bounded (server/Insights 2026-12-13).
    - Final trim (Specs, then issue, then description) if the total is still > `INPUT_MAX_TOKENS`. Never return messages over budget (FR-008).
  - **Tests:**
    - AC-6, with real `TiktokenTokenizer`: 100 files, 60k description, 20k issue, 10×30k docs → `inputTokens` ≤ 8000, `[truncated]`, spec statuses.
    - AC-18.
    - Diff section has `+4` and no `HUNK_BODY_7f3` (AC-1, prompt part).
    - AC-4: system lists blast as missing; `index_partial` reason present.
    - **Timing test (sync library call on untrusted input):** the AC-6 worst case with every untrusted text one unbroken letter run completes ≤ 2,000 ms.
- **Skills:** onion-architecture, fastify-best-practices — rules:
  - Stable instruction text lives in `src/prompts/*.md`; template placeholders are filled only with server constants.
  - Every PR-, issue- or repo-derived string goes through `wrapUntrusted`.
  - Budgets are enforced on server-counted tokens of bounded text.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/brief-prompt.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-6, AC-18, AC-4 (prompt), FR-005 (cap), FR-008, FR-024, NFR-001, NFR-003, NFR-006, EC-7, EC-25 · Depends on: S1, S5

### S7 — Brief repository [server]
- **Files:** `server/src/modules/brief/repository.ts` (new)
- **Change:** `BriefRepository(db)` implements `BriefStore`:
  - `get(ws, prId) → {json} | null`: `pr_brief` inner join `pull_requests` on `workspace_id`.
  - `upsert(ws, prId, json) → boolean`: one transaction that checks the PR's workspace, then `insert … onConflictDoUpdate({target: prBrief.prId, set: {json}})`.
  - No migration. The PK is the FK index; cascade delete gives NFR-012.
- **Skills:** drizzle-orm-patterns, onion-architecture — rules:
  - Tables without `workspace_id` join their owner.
  - Replace-one-row is a single upsert.
  - The repository returns raw JSON; parsing belongs to the service.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20`
- **Covers:** FR-015, NFR-012, AC-24 (data part) · Depends on: S1

### S8 — Brief service: facts, one call, validation, grounding, storage, slots, logs [server]
- **Files:**
  - `server/src/modules/brief/service.ts` (new)
  - `server/src/platform/prompt-log.ts` (modify: `PromptFeature` adds `'risk_brief'`)
  - `server/src/platform/container.ts` (modify: `get brief()`)
  - `server/test/brief-service.test.ts` (new)
- **Change:**
  - **`BriefService(deps: BriefDeps)`** takes narrow deps:
    - `pulls`: `getPull(ws, prId)` and `getPrFiles(prId)` from `reviewRepo`.
    - `repo(ws, repoId)`: owner, name, clonePath.
    - `intent(ws, prId)` → stored record or null, via `container.intent.getForPull`.
    - `blast(ws, prId)` via `container.blast.forPull`; any throw → missing.
    - `smartDiff(ws, prId)` via `container.smartDiff.forPull`, for roles and finding lines.
    - `github()` via `container.github()`; any throw → missing.
    - `docs(ws, repo)` = `container.projectContext.resolveForBrief`.
    - `resolveModel` = `resolveFeatureModel(container, ws, 'risk_brief')`; `llm(provider)`.
    - `countTokens` = `container.tokenizer.count`.
    - `store`, `now`, `llmTimeoutMs`, `slots` (S4).
  - **`get(ws, prId)`:**
    1. PR lookup first (404, FR-022).
    2. `generating` = `slots.isActive(prId)`.
    3. `PrBrief.safeParse(json)`; failure → `brief: null` (FR-016, AC-23).
    4. `stale` = brief exists and `brief.head_sha !== pr.headSha` (FR-017).
    - No LLM or GitHub call.
  - **`generate(ws, prId, log)`:**
    1. 404 first.
    2. `tryAcquire`, else 409 `brief_in_progress` (FR-018).
    3. Inside `try/finally`:
       - Capture `head_sha`.
       - Files empty → 409 `brief_no_files` (FR-019).
       - Collect facts per §9.5, note missing inputs; GitHub only when `linkedIssueNumber` finds one.
       - Build messages (S6); `logPrompt` exactly once (feature `risk_brief`, section names, sources, token sizes).
       - `llm = await deps.llm(provider)`; `ConfigError` → 500 `config_error` before any request (AC-13).
       - `withTimeout(llm.completeStructured({ model, schema: BriefModelOutput, schemaName, messages, maxRetries: 0, maxTokens: OUTPUT_MAX_TOKENS, reasoning: 'off', timeoutMs, sessionId }), llmTimeoutMs)`.
       - Error, or empty summary after trim → `classifyLlmFailure` (`platform/llm-failure.ts`) → 502 `brief_generation_failed`, generic message, no details (FR-011, FR-020).
       - `groundRisks`/`groundFocus` against the grounding set (stored files ∪ blast files when blast is not missing) → `snapLine` → `clampBrief`.
       - Build `PrBrief` (`history: {history: []}`, intent and blast snapshots or null, `inputs`), then `PrBrief.parse` (defensive).
       - Ownership guard (a late result is not stored); `store.upsert`.
  - **Outcome line:** one per generation, keys exactly as §9.6. `attempts` comes from `StructuredResult.attempts`. Never use `text|content|body|preview|diff|level` as keys.
  - **Tests** (in-memory store and stubs):
    - AC-4, AC-10 (fake clock 150,001 ms), AC-12, AC-13, AC-14 (captured log objects, exact key set, no summary or description text), AC-15, AC-16, AC-17, AC-20 (`llmTimeoutMs: 50`).
    - AC-1 request shape: 1 call, `maxRetries 0`, no `HUNK_BODY_7f3`.
    - AC-2 request params: `reasoning 'off'`, `maxTokens 3000`.
    - SF-1 document order through `docs` stub ordering.
- **Skills:** onion-architecture, fastify-best-practices, typescript-expert — rules:
  - The service owns the use case and checks tenancy before any I/O; the route only maps HTTP.
  - 5xx errors carry a generic message; the cause goes to the log only.
  - The slot is released in `finally`; a result that outlived its slot is never stored.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/brief-service.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** FR-001–FR-024 (service parts), AC-2, AC-4, AC-10, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-20, NFR-001, NFR-004, NFR-007, NFR-010, NFR-013, EC-1–EC-6, EC-12–EC-14, EC-16, EC-22, EC-24 · Depends on: S2, S4, S5, S6, S7

### S9 — Brief routes, registration, head SHA on detail refresh, integration tests [server]
- **Files:**
  - `server/src/modules/brief/routes.ts` (new)
  - `server/src/modules/index.ts` (modify)
  - `server/src/modules/pulls/routes.ts` (modify: one field)
  - `server/test/brief.it.test.ts` (new)
- **Change:**
  - `GET /pulls/:id/brief` with `schema: {params: IdParams, response: {200: PrBriefResponse}}`.
  - `POST /pulls/:id/brief` with `body: z.object({}).nullish()`, the same response, and `config.rateLimit {max: BRIEF_LIMITS.GENERATE_RATE_LIMIT, timeWindow: '1 minute'}`.
  - Each handler is one service call with `req.log`.
  - FR-026: add `headSha: detail.head_sha` to the `.set({...})` in `pulls/routes.ts:202-212`. The offline path is unchanged. No refactor of the route (known debt).
  - **it tests** (pattern `onboarding.it.test.ts`: `startPg`, `seed`, `buildApp` with an LLM stub, `MockGitHubClient`):
    - AC-1 (bodyless POST), AC-2 (Settings override), AC-5, AC-7 (both stub variants), AC-8, AC-9, AC-11, AC-21 (`rateLimit: true`, 6 posts from one `remoteAddress`), AC-23, AC-24, AC-25 (GitHub stub head `def456`, then failing stub).
    - AC-22 with the SF-1 data (temp-dir clone, real attachments through IF-4/IF-5).
- **Skills:** fastify-best-practices, onion-architecture — rules:
  - Params, body and response are Zod schemas on the route; optional bodies use `.nullish()`.
  - Per-route rate limits go in `config.rateLimit`.
  - One plugin per module, registered once in `modules/index.ts`.
- **Verify:** `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run test/brief.it.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (Docker)
- **Covers:** AC-1, AC-2, AC-5, AC-7, AC-8, AC-9, AC-11, AC-21, AC-22 (SF-1), AC-23, AC-24, AC-25, FR-016, FR-021, FR-022, FR-026, NFR-005, EC-17, EC-21, EC-23 · Depends on: S8

### S10 — Client brief data layer and value mirror [client]
- **Files:**
  - `client/src/lib/api.ts` (modify)
  - `client/src/lib/hooks/brief.ts` (new)
  - `client/src/lib/hooks/index.ts` (modify)
  - `client/src/lib/brief.ts` (new) and `client/src/lib/brief.test.ts` (new)
- **Change:**
  - `api.ts`: `getBrief(prId)` and `generateBrief(prId)`, type-only imports.
  - `lib/brief.ts`:
    - Mirrors `BRIEF_POLL_MS`, `BRIEF_NAV_MESSAGE_MS` and the list maxima.
    - `RISK_KIND_ICON` (§11 icons, fallback AlertTriangle) and `SEVERITY_COLOR`.
    - `parseFileRef` (the client copy for navigation only).
    - `briefDeepLink(repoId, number, file, line?)`: `URLSearchParams`-free manual build with `encodeURIComponent`, so AC-37 matches exactly (`%20`, not `+`).
    - `briefErrorKey(err)` per §9.2: 409 `brief_in_progress` → null.
  - `brief.test.ts`:
    - The mirror sync test against the vendored file (pattern `project-context.test.ts`).
    - The AC-19 client half: parse with the client copy of `PrBriefResponse` (test-only import).
    - AC-37 URL; error keys.
  - `hooks/brief.ts`:
    - `briefKeys` factory.
    - `usePrBrief(prId)` with `refetchInterval: q => q.state.data?.generating ? BRIEF_POLL_MS : false`.
    - `useGenerateBrief(prId)` with `meta: {silentError: true}`; success sets the data; a 409 in-progress invalidates the query.
- **Skills:** frontend-architecture, react-best-practices, typescript-expert — rules:
  - Hooks that call `api` or own a query key live in `src/lib/hooks` with a key factory.
  - Runtime values are mirrored with a sync test; only `import type` from shared.
  - Inline-rendered errors set `meta.silentError`.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run src/lib/brief.test.ts --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-19 (client), AC-37 (URL), FR-025, FR-036 (polling), FR-041 (no toast) · Depends on: S1

### S11 — `brief.json` copy [client]
- **Files:** `client/messages/en/brief.json` (modify)
- **Change:** every key and text in spec §11 "Copy" and §9.2:
  - New: `title`, `generate`, `generating`, `regenerate`, `block.focus`, `noFocus`, `missing` (ICU `{list}`), `missingKind.*`, `stale`, `staleAction`, `whyRisk`, `openInDiff`, `notInDiff`, `errors.notFound|noFiles|rateLimited|missingKey|generationFailed|loadFailed`, `retry`.
  - Changed: `unavailable`, `unavailableHint`, `block.risks` → "Risk areas".
  - `block.history`, `noHistory`, `overlap` and `why.*` stay untouched.
  - `missingKey` uses a `<link>` tag for `t.rich`, pointing to the Settings models page (implementer checks the route under `client/src/app/settings`).
- **Skills:** next-best-practices — rules:
  - Every visible string is a key.
  - Lists are joined in code with the locale list formatter, never with hard-coded commas in the message; or the message takes `{list}` as stated.
  - Links inside messages use `t.rich`.
- **Verify:** `cd client && node -e "JSON.parse(require('fs').readFileSync('messages/en/brief.json','utf8'))"`
- **Covers:** FR-047, NFR-009, V-4 (copy) · Depends on: —

### S12 — Files changed navigation target (file, line) [client]
- **Files:**
  - `client/src/app/repos/[repoId]/pulls/[number]/page.tsx` (modify)
  - `DiffTab/DiffTab.tsx` (+ `DiffTab.test.tsx`)
  - `client/src/components/diff-viewer/{DiffViewer/DiffViewer.tsx, FileCard/FileCard.tsx, CodeLine/CodeLine.tsx, styles.ts}` and `DiffViewer/DiffViewer.test.tsx` (modify)
- **Change:**
  - The page reads `file` and `line` from `search` (line: positive integer, else ignored) and passes `target={{path, line}}` to `DiffTab`, which passes it down to `DiffViewer`.
  - `FileCard`, when `target.path === file.path`:
    - Forces `open` (`useEffect` sets it true when it becomes the target).
    - Sets `aria-current="true"` and the outline style (`var(--accent)` border).
    - Calls `ref.scrollIntoView({block: 'start'})` after render. Because the smart-order skeleton renders first, the effect depends on `[isTarget, lines.length]`.
  - `CodeLine` gets `highlighted` and a ref. With `line` rendered (`newNo === line`, not `del`), that line scrolls `{block: 'center'}` and gets a highlight background (FR-039). Otherwise only the file is targeted (EC-18).
  - Unknown file → nothing targeted, no error (AC-49).
  - Re-click (AC-38): returning to Overview and clicking again changes `tab`, so DiffTab remounts and the effect re-fires. Assert it with a remount in the test. jsdom has no `scrollIntoView`: stub it on `Element.prototype`.
  - e2e flow 05 waits only for `tab=diff` (unchanged).
- **Skills:** react-best-practices, frontend-architecture, react-testing-library — rules:
  - The navigation target lives in the URL; components derive it, with no duplicated state.
  - Imperative scrolling only in effects, keyed on the target.
  - Shared diff-viewer props are optional, so other users of `DiffViewer` are unchanged.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest related src/components/diff-viewer/FileCard/FileCard.tsx src/components/diff-viewer/CodeLine/CodeLine.tsx "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx" --run --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-38, AC-39, AC-49, FR-038, FR-039, EC-18, EC-26 · Depends on: —

### S13 — PR Brief section on Overview [client]
- **Files:**
  - `.../[number]/_components/OverviewTab/{OverviewTab.tsx, OverviewTab.test.tsx}` (modify)
  - New folders under `.../[number]/_components/PrBrief/`: `PrBrief.tsx`, `PrBrief.test.tsx`, `helpers.ts`, `helpers.test.ts`, `styles.ts`, `index.ts`
  - `_components/{BriefHeader, RiskAreas, ReviewFocus, MissingNote, BriefSkeleton}/` (each with `index.ts` and a test)
- **Change:** per spec §10 state diagram and §11.
  - **`PrBrief({prId, repoId, number, diffPaths, reviews, onNavigate})`:**
    - Loading → skeleton.
    - Empty → card plus "Generate brief", with `IntentPanel` and `BlastRadiusPanel` below (FR-049).
    - Generating → `aria-busy` region with the skeleton; button "Generating…" disabled (FR-046, AC-45).
    - Ready:
      - `BriefHeader`: VerdictBanner reuse when a latest review exists (FR-042, newest review as `DiffTab/helpers.latestReview`), else the summary text; the refresh icon button labelled `regenerate` (FR-035).
      - The stale hint with `staleAction` (FR-040).
      - Two cards: [IntentPanel + RiskAreas] and [BlastRadiusPanel] (FR-032).
      - ReviewFocus with a count badge; MissingNote (FR-033).
    - Error → inline banner from `briefErrorKey`; the previous brief stays (FR-035, FR-041).
  - **RiskAreas:** row = kind icon coloured by severity, title, first ref in mono; a native `<button aria-expanded>` labelled `whyRisk` toggles explanation and all refs (FR-043). Activating a risk or a ref navigates (FR-044).
  - **ReviewFocus:** `<ol>` of `<a href={briefDeepLink}>` named with `openInDiff`.
  - **Navigation:** `onClick` calls `onNavigate(file, line)` with `preventDefault`. The page does `router.push` of the deep link when `diffPaths` has the file, else shows `notInDiff` in an `aria-live` region for `BRIEF_NAV_MESSAGE_MS` (FR-045).
  - Model text is rendered as plain React text only (V-6).
  - OverviewTab renders `PrBrief` first, then the description. Intent and Blast render only inside PrBrief, so they are not duplicated.
  - The page passes `pr.files` paths, `reviews`, `repoId`, `number` and `onNavigate`.
  - **Tests:** AC-30–AC-36, AC-40–AC-48, with mocked hooks, fake timers and a toast spy.
- **Skills:** react-best-practices, frontend-architecture, next-best-practices, react-testing-library — rules:
  - UI state derives from server state (`brief`, `stale`, `generating`) plus mutation status.
  - Native buttons and links with accessible names; `aria-expanded` and `aria-busy` as specified.
  - Untrusted model text is rendered as text, never `dangerouslySetInnerHTML`.
- **Verify:** `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/PrBrief" "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab" --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- **Covers:** AC-30–AC-36, AC-37 (activation), AC-40–AC-48, FR-030–FR-037, FR-040–FR-049, NFR-008, NFR-009, V-4, V-6 · Depends on: S10, S11, S12

### S14 — Documentation [docs]
- **Files:**
  - `server/README.md` (brief routes, errors, rate limit; attachment order semantics)
  - `client/README.md` (Overview PR Brief; `?tab=diff&file=&line=`)
  - `docs/specs/2026-12-14-pr-why-risk-brief.md` §19 is filled **only by the main session/specreator** if a deviation is accepted (the doc-writer does not edit specs)
- **Skills:** — · **Verify:** — · **Covers:** — · **Depends on:** S9, S13

## Execution
| Wave | Task | Agent | Steps | Owns files | Inputs | Outputs | Verify |
|---|---|---|---|---|---|---|---|
| 1 | T1 brief contract | implementer | S1 | both `contracts/brief.ts`, `server/test/contracts.test.ts` | brief spec §9.1, §9.3 | `reports/T1.md` | S1 verify |
| 1 | T2 PC server order | implementer | S2 | `server/src/db/schema/project-context.ts`, new migration + meta, `server/src/modules/project-context/*`, its tests | PC spec §3, §8, FR-042–044, FR-051; SF-1 rule | migration generated (not applied); `reports/T2.md` | S2 verify (Docker) |
| 1 | T3 PC client reorder | implementer | S3 | `client/src/components/project-context/**`, `ProjectContextView/*`, `context.json`, `TraceBody.test.tsx` | PC spec §11, FR-045–053 | `reports/T3.md` | S3 verify, then `cd client && pnpm exec vitest run --changed main --silent 2>&1 \| grep -E "Test Files\|Tests \|FAIL\|Error"` |
| 2 | T4 brief server core | implementer | S4, S5, S6 | `server/src/platform/generation-slots.ts`, `server/src/modules/onboarding/slots.ts` (+ its test), `server/src/modules/brief/{constants,helpers,prompt}.ts`, `server/src/prompts/brief.system.md`, `server/test/brief-{helpers,prompt}.test.ts` | T1 | `reports/T4.md` | S4–S6 verify |
| 2 | T5 client data + copy + diff target | implementer | S10, S11, S12 | `client/src/lib/{api.ts,brief.ts,brief.test.ts}`, `client/src/lib/hooks/{brief,index}.ts`, `brief.json`, `page.tsx`, `DiffTab/*`, `components/diff-viewer/{DiffViewer,FileCard,CodeLine}/*`, `diff-viewer/styles.ts` | T1 | `reports/T5.md` | S10–S12 verify |
| 3 | T6 brief server lane | implementer | S7, S8, S9 | `server/src/modules/brief/{repository,service,routes}.ts`, `server/src/modules/index.ts`, `server/src/platform/{prompt-log,container}.ts`, `server/src/modules/pulls/routes.ts`, `server/test/brief-service.test.ts`, `server/test/brief.it.test.ts` | T1, T2, T4 reports | API live; `reports/T6.md` | S8, S9 verify; checkpoint `cd server && pnpm typecheck && pnpm exec vitest run --changed main --exclude '**/*.it.test.ts' --silent 2>&1 \| grep -E "Test Files\|Tests \|FAIL\|Error"` |
| 3 | T7 client brief UI | implementer | S13 | `OverviewTab/*`, `PrBrief/**` | T5 report; design `docs/design/pr-brief-screen.jsx`, screenshots | `reports/T7.md` | S13 verify; checkpoint `cd client && pnpm typecheck && pnpm exec vitest run --changed main …` |
| 4 | T8 docs | doc-writer | S14 | `server/README.md`, `client/README.md` | T2–T7 reports | `reports/T8.md` | — |

Notes:
- T3 depends on nothing and can run in wave 1.
- T1 and T2 both touch the `server` package. The brief contract change breaks no runtime reader (spec §9.4), so a transient typecheck from either is safe. No worktree is needed.
- T6 is the largest task. If it nears 60 turns, it stops after S8 with `partial` and S9 runs as a follow-up.
- T5 owns `page.tsx` in wave 2. T7 needs `onNavigate` and the props of `page.tsx`: T7 may modify `page.tsx` in wave 3, because T5 is done by then. List it in T7's report.
- After wave 3, `/implement` runs plan-verifier, then architecture-reviewer and security-reviewer. T8 runs after that.

## Whole-change verification
- `cd server && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run --exclude '**/*.it.test.ts' --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- `cd server && pnpm exec vitest run .it.test --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (Docker; DB and route data paths are touched: brief, project-context order and run, settings-models, intent, onboarding)
- `cd client && pnpm typecheck 2>&1 | tail -20 && pnpm exec vitest run --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`
- `cd mcp && npx --no-install vitest run --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (V-9, PC-V-6)
- `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` (empty) — V-3
- `git diff --exit-code main -- server/src/db/migrations/0000_init.sql server/src/db/migrations/0013_third_clea.sql server/src/db/migrations/0014_flowery_preak.sql` — PC NFR-008
- **e2e (required by the user):** `E2E_PG_PORT=5440 ./scripts/e2e.sh` — flow 05 and the rest pass unchanged (V-9). Script not re-read.
- **Real page load:** apply the migration (`cd server && pnpm db:migrate`, by the user). Stop the client dev server, clear `client/.next`, start one `pnpm dev`. Then `curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/repos/<repo>/pulls/<n>` → 200.
- **One real model run (V-1, required by the user; no OpenAI key):**
  1. In Settings → Models set `risk_brief` to an OpenRouter non-reasoning model (e.g. `openai/gpt-4.1` via OpenRouter, or `z-ai/glm-4.7-flash`). Generate once on a real PR with files, Intent, Blast and one attached spec.
  2. Then set `deepseek/deepseek-v4-flash` (reasoning) and generate once.
  3. Optionally run once with an Anthropic model.
  - Pass when, for each run: a non-empty brief; exactly one `prompt.assembled` record with feature `risk_brief`; outcome line `attempts: 1`, `inputTokens` ≤ 8000, `tokensIn` recorded; every stored path is in the PR or blast map.
  - Also confirm the default `openai/gpt-4.1` answers 500 `config_error` with the Settings link (AC-13/AC-48 live).
  - Record the results in `verification.md`.
- **Manual items (plan-verifier reports them as manual):** V-2 (video script), V-5 (20 IF-1 calls, p95), V-7 (keyboard), V-8 (delivery), PC-V-9 (drag, then run, then trace order).

## Risks & open questions
- **SF-1 blocks only AC-22's literal data.** Until specreator amends FR-005 and AC-22, plan-verifier will flag AC-22 as not matching. Ask specreator for a revision 2 before T6 starts, or record the change in §19 as a deviation the user accepts.
- **Default model:** `openai/gpt-4.1` fails for this user (no OpenAI key). The brief works only after picking a model in Settings, so the demo video must show the Settings choice or SF-2 must be resolved.
- **Blast callers capped at 20 without a flag** (server/Insights 2026-12-08): grounding may drop a valid caller ref, and there is no fix in scope.
- **Server and provider token counts differ** (A-5): V-1 records both.
- **Strict JSON-schema mode:** `BriefModelOutput` is untested on each provider; the real runs cover it. An `invalid_output` there means adjusting the schema, never adding retries.
- **OpenRouter ignores `timeoutMs`:** a late result is discarded by the slot guard but still paid for (accepted, as for onboarding).
- **Migration backfill order:** `COLLATE "C"` byte order equals the JS code-unit order for ASCII and BMP paths without surrogates; non-BMP paths may differ slightly. This affects only the initial order (accepted).
- **Testcontainers flakes** (server/Insights 2026-12-05, 2026-12-08): rerun once before debugging.
- **Unverified file internals** (see the header note): implementers adapt line numbers; behaviour stays as specified.

## Spec feedback (unchanged specs; for specreator)
- **SF-1** brief spec FR-005, §3 "Attached documents", AC-22, §9.3 Specs row and Q-1: the user chose Q-1 (c). Proposed text: the BO rule from Context → Decisions.
  - Proposed AC-22: "Given in the PR's repository agent A with own order [`docs/b.md`], enabled skill S linked to A with [`Specs/a.md`, `docs/c.md`], and unlinked skill U with [`docs/z.md`, `docs/b.md`], When generating, Then the specs section lists `docs/b.md`, `Specs/a.md`, `docs/c.md`, `docs/z.md` in that order and `inputs.specs` lists all four as `sent`; with no clone, `missing_inputs` contains "specs"".
  - The old data would give `docs/b.md` first, so the AC must change.
- **SF-2** brief spec V-1 and Q-6: V-1 asks for a run with "the default `risk_brief` model". The default is `openai/gpt-4.1`, and the user has no OpenAI key. Suggest: V-1 uses "the workspace's configured `risk_brief` model and one OpenRouter reasoning model". Alternatively, reopen Q-6 (b), an OpenRouter default (registry plus `settings-models.it.test.ts:54-57`).
- **SF-3** brief spec FR-042, AC-41: "latest review" (A-8) is the newest single agent run. VerdictBanner needs `blockers` and `score`; the plan derives them as the Findings tab does. Confirm the score source if it differs.
- **SF-4** project-context spec PC-AC-47: also names "the Project Context page". The plan adds the icon there (FR-053 says so). No change needed; noted for traceability.

## Reviewer hand-off
- **Architecture:**
  - `modules/brief` keeps route → service → repository, with narrow `BriefDeps` and no whole Container.
  - It reuses intent, blast, smart-diff and projectContext only through container services (no sibling internals). `GenerationSlots` moved to `platform/`.
  - `pr_brief` is accessed through a join to `pull_requests.workspace_id`.
  - Project Context: the order is stored (a new migration with backfill, applied files untouched) and the service never re-sorts user order. The `effectiveLinks` ordering now feeds BO.
  - The one-line edit to `pulls/routes.ts` does not extend the known Drizzle-in-route debt.
  - Client: hooks in `src/lib/hooks/brief.ts`, a mirror with a sync test, type-only shared imports. The PrBrief components are colocated. The diff-viewer target props are optional.
- **Security-sensitive spots:**
  - `server/src/modules/brief/prompt.ts` and `server/src/prompts/brief.system.md`: PR title and description, issue text, document texts and paths are untrusted (prompt injection). Check `wrapUntrusted` coverage and the token budget.
  - `server/src/modules/brief/helpers.ts`: regexes and parsing over untrusted patches, body and model refs (bounds, linear patterns, timing tests). Path normalisation and grounding decide which paths reach users.
  - `server/src/modules/brief/service.ts`:
    - Tenancy before I/O.
    - The GitHub issue fetch uses an untrusted number.
    - 502 responses carry no details.
    - Logs carry no text.
    - Rate limit.
  - `server/src/modules/project-context/service.ts` (`resolveForBrief`): reads clone files by attached path; only tracked Markdown paths via `deps.read` (contained read).
  - `server/src/db/migrations/0015_*.sql`: hand-edited backfill.
  - Client `PrBrief/**`: model text rendered as text. Deep links are built from model-supplied paths with `encodeURIComponent` and stay in-app (no external URL).
  - `server/src/modules/pulls/routes.ts`: head SHA from GitHub stored.

## Verification ledger (≤ 8 KB)
- **Unit tests:**
  - AC-3, AC-16, AC-17 · grounding, snapping, clamping · brief/helpers.ts · `cd server && pnpm exec vitest run test/brief-helpers.test.ts`
  - AC-6, AC-18 · budget, untrusted wrapping · brief/prompt.ts · `… vitest run test/brief-prompt.test.ts`
  - AC-4, AC-10, AC-12, AC-13, AC-14, AC-15, AC-20 · service rules, slots, logs · brief/service.ts, platform/generation-slots.ts · `… vitest run test/brief-service.test.ts`
  - AC-19 · contract both copies · both brief.ts · `… vitest run test/contracts.test.ts`; `cd client && pnpm exec vitest run src/lib/brief.test.ts`
- **Server integration (Docker):** AC-1, AC-2, AC-5, AC-7, AC-8, AC-9, AC-11, AC-21, AC-22 (SF-1 data), AC-23, AC-24, AC-25 · brief routes, service, repository, pulls/routes.ts · `cd server && pnpm exec vitest run test/brief.it.test.ts`
- **Client unit:**
  - AC-30–AC-36, AC-40–AC-48 · PrBrief UI · PrBrief/**, OverviewTab · `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/PrBrief" "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab"`
  - AC-37 · deep link · lib/brief.ts, ReviewFocus · `… vitest run src/lib/brief.test.ts` plus the PrBrief tests
  - AC-38, AC-39, AC-49 · diff target · FileCard, CodeLine, DiffTab · `cd client && pnpm exec vitest run src/components/diff-viewer "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab"`
- **Project Context:**
  - PC-AC-39, PC-AC-40, PC-AC-45, PC-AC-46 · stored and effective order, migration · project-context/*, migration 0015 · `cd server && pnpm exec vitest run test/project-context-order.it.test.ts test/project-context-run.it.test.ts`
  - PC-AC-41, PC-AC-43, PC-AC-44, PC-AC-47 · reorder UI, copy, icon · components/project-context/**, ProjectContextView · `cd client && pnpm exec vitest run src/components/project-context "src/app/repos/[repoId]/context"`
  - PC-AC-42 · trace order · TraceBody.test.tsx · `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer"`
- **Other verification:**
  - V-1 · real runs, OpenRouter (default and reasoning model) and optionally Anthropic · manual, server log
  - V-2, V-7, V-8, PC-V-9 · demonstrations and inspection · manual
  - V-3 · `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts`
  - V-4, V-6 · inspection of PrBrief/** and brief.json
  - V-5 · 20 × `curl` IF-1, p95 ≤ 300 ms · manual
  - V-9, PC-V-6 · `cd mcp && npx --no-install vitest run`; `E2E_PG_PORT=5440 ./scripts/e2e.sh`
  - V-10 · this ledger: every AC is stubbed
- **Steps → tasks:** S1 contract · T1 · S2 PC order · T2 · S3 PC UI · T3 · S4 slots · T4 · S5 helpers · T4 · S6 prompt · T4 · S7 repository · T6 · S8 service · T6 · S9 routes, head SHA, it · T6 · S10 client data · T5 · S11 copy · T5 · S12 diff target · T5 · S13 PrBrief UI · T7 · S14 docs · T8
- **Constraints:** C1 shared copies · C2 migrations (new 0015 only, applied files untouched, applying left to the user) · C3 route Zod · C4 tenancy join · C5 module registry · C6 repo-intel via container · C7 client placement · C8 type-only shared imports · C9 Docker · C10 output discipline
- **Out of scope:** OUT1 history and cost line · OUT2 P-3, P-4, P-7 · OUT3 text search and page reorder · OUT4 mcp and reviewer-core · OUT5 listFiles pagination · OUT6 pulls-route refactor
- **WC** · whole-change verification · — · server unit and it, client full plus typecheck, mcp, e2e, brief.ts diff, migration diff, page load, real model runs
- **Spec coverage map, brief:**
  - FR-001 → AC-1 · FR-002 → AC-5 · FR-003 → AC-1, AC-4 · FR-004 → AC-15 · FR-005 → AC-22 · FR-006 → AC-1, AC-7 · FR-007 → AC-1, AC-2
  - FR-008 → AC-6 · FR-009 → AC-2, AC-20 · FR-010 → AC-4, AC-5, AC-15, AC-22 · FR-011 → AC-7 · FR-012 → AC-3, AC-4 · FR-013 → AC-16 · FR-014 → AC-17
  - FR-015 → AC-1, AC-8 · FR-016 → AC-8, AC-23 · FR-017 → AC-9 · FR-018 → AC-10 · FR-019 → AC-12 · FR-020 → AC-7, AC-13, AC-20 · FR-021 → AC-21
  - FR-022 → AC-11 · FR-023 → AC-14 · FR-024 → AC-18 · FR-025 → AC-19, V-3 · FR-026 → AC-25
  - FR-030 → AC-30 · FR-031 → AC-31 · FR-032 → AC-31, AC-32 · FR-033 → AC-33 · FR-034 → AC-34 · FR-035 → AC-35 · FR-036 → AC-36 · FR-037 → AC-37
  - FR-038 → AC-38, AC-49 · FR-039 → AC-39 · FR-040 → AC-40 · FR-041 → AC-35, AC-48 · FR-042 → AC-41 · FR-043 → AC-42 · FR-044 → AC-43 · FR-045 → AC-44
  - FR-046 → AC-45 · FR-047 → V-4 · FR-048 → AC-46 · FR-049 → AC-47
  - NFR-001 → AC-1, AC-6, V-1 · NFR-002 → V-5, AC-20 · NFR-003 → AC-6 · NFR-004 → AC-7, AC-10, AC-20 · NFR-005 → AC-11 · NFR-006 → AC-3, AC-18, V-6
  - NFR-007 → AC-14 · NFR-008 → AC-42, AC-45, V-7 · NFR-009 → V-4 · NFR-010 → AC-14, AC-20 · NFR-011 → V-3, V-9 · NFR-012 → AC-1, AC-24 · NFR-013 → V-10
  - EC-1 → AC-5 · EC-2, EC-3 → AC-4 · EC-4 → AC-5 · EC-5 → AC-15 · EC-6 → AC-22 · EC-7 → AC-6 · EC-8 → AC-16 · EC-9 → AC-3 · EC-10 → AC-3, AC-18
  - EC-11 → AC-46 · EC-12 → AC-7 · EC-13 → AC-9 · EC-14 → AC-10 · EC-15 → AC-36 · EC-16 → AC-10 · EC-17 → AC-23 · EC-18 → AC-49 · EC-19 → AC-37
  - EC-20 → AC-3 · EC-21 → AC-1 · EC-22 → AC-13, AC-48 · EC-23 → AC-24 · EC-24 → AC-5 · EC-25 → AC-6 · EC-26 → AC-38
  - AC-1..AC-25, AC-30..AC-49 and V-1..V-10 as listed above
- **Spec coverage map, project context (revision-3 delta):**
  - FR-008 → PC-AC-41 · FR-042 → PC-AC-39 · FR-043 → PC-AC-40, PC-AC-46 · FR-044 → PC-AC-40 · FR-045, FR-047, FR-052 → PC-AC-41 · FR-046 → PC-AC-43
  - FR-048 → PC-AC-41, PC-AC-43 · FR-049 → PC-AC-44 · FR-050 → PC-AC-42 · FR-051 → PC-AC-45 · FR-053 → PC-AC-47
  - NFR-008 → PC-AC-45, PC-V-6 · NFR-009 → PC-AC-43 · EC-16..EC-18 → PC-AC-40 · EC-19 → PC-AC-41 · EC-20 → PC-AC-45 · EC-21 → PC-AC-39, PC-AC-46 · SC-004 → PC-V-9, PC-AC-40

## Context pack (≤ 3 KB)
- **Insights:**
  - server: single call ≠ one request, and reasoning eats the output (2026-12-13); tokenizer quadratic (2026-12-13); null POST body (2026-12-04); resolveFeatureModel (2026-12-03, 2026-12-05); pino redact keys and `level` (2026-12-05); 5xx leaks (2026-12-01); shared drift and never edit migrations (2026-11-27); 100-file cap (2026-12-06); blast callers cap (2026-12-08); buildApp warn count (2026-12-08); detail refresh head SHA (2026-12-14).
  - client: shared value import 500s (2026-12-02); silentError (2026-12-02); fireEvent (2026-11-27); Checkbox ariaLabel (2026-12-02); order-only change ignored (2026-12-14); restart next dev and clear `.next` (2026-12-05).
- **Constraints:**
  - C1 both shared copies identical (`CLAUDE.md`)
  - C2 new migration only; `pnpm db:generate`; applying left to the user (`server/AGENTS.md`)
  - C3 Zod on routes, `.nullish()` body (`server/AGENTS.md`)
  - C4 workspaceId; `pr_brief` joins `pull_requests` (`server/AGENTS.md`)
  - C5 `modules/index.ts` (`server/AGENTS.md`)
  - C6 repo-intel via container (`server/AGENTS.md`)
  - C7 hooks/api, i18n, vendor/ui, colocated `_components` (`client/AGENTS.md`)
  - C8 type-only shared imports (client/Insights)
  - C9 Docker for it tests
  - C10 vitest `--silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"` (implement §6)
- **Skills** (mapping not re-checked against routing.json):
  - server → onion-architecture (pure helpers, service owns tenancy), fastify-best-practices (route schemas, `config.rateLimit`, generic 5xx), zod (single schema, nullable), typescript-expert (contract only)
  - db → drizzle-orm-patterns, postgresql-table-design (backfill before NOT NULL, ordered reads, one-statement upsert)
  - client → frontend-architecture (hooks with key factory, colocation), react-best-practices (derived state, native controls), next-best-practices (`t.rich`, ICU), react-testing-library (role and name queries, fireEvent)
- **Known debt touching these files** (from the Onboarding plan's pack; ids not re-checked): `server/src/modules/pulls/routes.ts` Drizzle in routes; `server/src/app.ts` 5xx leaks; services take the whole Container; routes without response schemas; `client/src/**` screens bypass i18n; hand-typed query keys. None is to be copied or fixed here.