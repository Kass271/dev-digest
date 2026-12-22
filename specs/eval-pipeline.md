---
title: Eval Pipeline — regression set for review agents
feature: eval-pipeline
created: 2026-12-20
scope: cross-module
modules: [server, client, evals, claude-harness]
status: approved
revision: 2
author: specreator
design:
  - "SRC-1 text: L06 homework task (translated), scratchpad l06-homework/task.md"
  - "SRC-2 image 10.png: PR page, FindingCard with 'Turn into eval case'"
  - "SRC-3 image 11.png: Eval Dashboard (all agents)"
  - "SRC-4 image 12.png: Eval Dashboard → agent detail"
  - "SRC-5 image 13.png: Compare runs modal"
  - "SRC-6 image 14.png: Agent editor → Evals tab"
  - "SRC-7 image 15.png: Eval case editor modal"
  - "SRC-8 image 16.png: Skill editor → Evals tab (reference only, D-2)"
  - "SRC-9 code: template contracts and schema (0000_init.sql, knowledge.ts, eval-ci.ts)"
  - "SRC-10 code: evals/ package and .claude/hooks/"
related:
  - TESTING.md
  - evals/README.md
  - .claude/hooks/pr-self-review-gate.py
updated: 2026-12-20
---

# Eval Pipeline — regression set for review agents

> Scope: cross-module: server, client, evals, claude-harness (`.claude/`) · Design sources: SRC-1 text · SRC-2..SRC-8 design images · SRC-9/SRC-10 code
> Location note: this spec lives at `specs/eval-pipeline.md` by user decision D-1 (the homework checklist names this path), not in `docs/specs/YYYY-MM-DD-…`.

## 0. Sources

| ID | Type | Reference | Version / date read |
|---|---|---|---|
| SRC-1 | request (text) | L06 homework "Eval Pipeline", user-provided, translated: user scenarios, "Possible implementation", "Check: pnpm verify:l06", acceptance criteria, submission checklist, extra tasks (own skill eval, Case Editor, trends, hard gate before git push) | 2026-12-20 |
| SRC-2 | design image | `10.png` — PR page → Review runs → expanded FindingCard, actions Accept · Dismiss · Learn · **Turn into eval case** · Reply to author | 2026-12-20 |
| SRC-3 | design image | `11.png` — Eval Dashboard: agent cards (model chip, "Last run v7 · date · 17/20 pass", sparkline, RECALL/PREC/CITE), "Recent eval runs · all agents", "Run all agents" | 2026-12-20 |
| SRC-4 | design image | `12.png` — Eval Dashboard → Security Reviewer: alert banner, metric cards with deltas and sparklines, METRIC TREND, RECENT RUNS with checkboxes + Compare, agent selector, "30 days", "Run eval" | 2026-12-20 |
| SRC-5 | design image | `13.png` — Compare runs v6 → v7 modal: metric old → new with deltas, SYSTEM PROMPT DIFF, Close, "Promote v7" | 2026-12-20 |
| SRC-6 | design image | `14.png` — Agents → editor tabs Config · Skills · Context · **Evals** · Stats · CI: EVAL METRICS cards, "Eval cases 3/5 passing", Run all evals, New eval case, case rows | 2026-12-20 |
| SRC-7 | design image | `15.png` — "Eval case · stripe-key-leak" modal: Name, Input tabs Diff · Files · PR meta, Expected output JSON editor, valid JSON badge, "+ Finding skeleton", last-run panel, Run on save, Cancel / Run case / Save | 2026-12-20 |
| SRC-8 | design image | `16.png` — Skills → skill editor → Evals tab (reference only, D-2) | 2026-12-20 |
| SRC-9 | code (template) | `server/src/db/migrations/0000_init.sql:116-140`, `server/src/vendor/shared/contracts/knowledge.ts:28-63`, `server/src/vendor/shared/contracts/eval-ci.ts:15-89` and the client copies | 2026-12-20 |
| SRC-10 | code (harness) | `evals/README.md`, `evals/skills/unit-testing/*`, `.claude/hooks/pr-self-review-gate.py`, `.claude/hooks/insights-guard.py`, `.claude/settings.json` | 2026-12-20 |
| SRC-11 | user decisions | D-1..D-4 relayed by the main session, 2026-12-20 | 2026-12-20 |

## 1. Context

DevDigest's review agents change often (system prompt, model, linked skills), and today nothing tells
the user whether a change made an agent better or worse: the `eval_cases` / `eval_runs` tables and
eval contracts exist in the template but no code reads or writes them (§4). This feature adds a
regression set per agent that lives in Postgres next to the findings it came from, a run over a
frozen snapshot of that set with mechanical scoring (same file + overlapping lines, no LLM judge),
and the UI to grow the set, run it and compare runs. Around it, the developer's own harness gets a
mechanical pre-push gate and a regression eval for one of their skills (SRC-1 extras).

## 2. Goals / Non-goals

| ID | Goal (business objective) | Source | Measured by |
|---|---|---|---|
| G-1 | After a change to an agent's prompt, model or linked skill, the user sees whether recall, precision and citation accuracy went up or down on a fixed case set | SRC-1 intro, user scenarios 3–5 | SC-001 |
| G-2 | The regression set grows cheaply from real review outcomes (accepted / dismissed findings) and from hand-written incidents | SRC-1 scenarios 1–2, extra "Case Editor" | SC-002 |
| G-3 | Every eval run is explainable: model, prompt (agent) version, dataset version and cost are recorded and shown | SRC-1 scenario 6, AC "a run stores dataset version, agent config and model" | SC-003 |
| G-4 | Claude Code cannot push while the mechanical eval checks are red | SRC-1 extra "hard gate before git push" | SC-004 |
| G-5 | The developer can show that removing an important rule from their own skill is caught by its eval | SRC-1 extra "eval of own skill" | SC-005 |

Non-goals:
- Skill-level product evals (SRC-8, skill editor Evals tab). D-2 keeps it reference only; `EvalOwnerKind` keeps `skill` but the API rejects it (FR-004). See [PROPOSAL P-5].
- An LLM judge or explanation-quality score in the product pipeline. SRC-1: "an LLM-as-judge is not needed for the basic match … if added later it must be a separate metric, not part of mechanical recall".
- "Promote vN" in the compare modal (SRC-5): restoring an older config is not in the task's scenarios. See [PROPOSAL P-1].
- The design's other elements that the task does not ask for: FindingCard "Learn" and "Reply to author" (SRC-2), agent editor "Stats" and "CI" tabs (SRC-6), sidebar Memory / Multi-Agent Review / Agent Performance / CI Runs (SRC-3), agent list cards' "142 runs · 78% accept" line (SRC-6).
- Replaying a past agent version: a run always uses the agent's **current** configuration.
- Running eval cases with repo-intel, project context, memory or PR intent (cases have no repository; FR-021).
- MCP tools or e2e browser flows for evals (no current consumer, §9.4).
- Running the own-skill eval or the sensitivity test in CI or in `verify:l06` (they need a model).

## 3. Definitions

| Term | Meaning |
|---|---|
| Eval case | A saved test for one agent: name, input diff, optional PR meta (title, description), and a list of expectations. Owned by exactly one agent. |
| Expectation | One mechanical assertion in a case: `kind` (`must_find` or `must_not_flag`), `file`, `start_line`, `end_line`, plus optional informational `severity`, `category`, `title` (never scored). |
| must_find | The agent's grounded findings must include at least one finding that matches this location. |
| must_not_flag | No grounded finding may match this location. |
| No-findings case | A case whose expectation list is empty: the agent must return no grounded finding at all (design "empty []", SRC-6). |
| Match | A grounded finding matches an expectation when the normalized file paths are equal and the line ranges `[start_line, end_line]` overlap (share at least one line). Normalization strips a leading `a/`, `b/` or `./`; the comparison is case-sensitive. |
| Grounded finding | A finding the review engine kept after its citation-grounding gate (`reviewer-core/src/grounding.ts:6,33`). |
| Invalid citation | A finding the engine produced but the grounding gate dropped (cited file not in the diff, or lines outside every hunk). |
| Eval run | One execution of an agent over a frozen snapshot of cases. Scope `all` (every case of the agent at start) or `case` (one case, from the editor or a case row). |
| Full run | An eval run with scope `all`. Only full runs appear in history, trends, deltas, alerts and dashboard metrics. |
| Snapshot | The copy, taken when a run starts, of each case's name, diff, PR meta and expectations, and of the agent's configuration. A run reads only its snapshot. |
| Config snapshot | Provider, model, system prompt, strategy, agent version (`agents.version`) and the effective skills (name + version) at run start [ASSUMPTION A-1: these fields fully identify the configuration that affects eval output]. |
| Agent version / prompt version | The agent's `version` integer (shown as `vN`), bumped on every config change (`server/src/modules/agents/service.ts:121,184,211`). The design's "v7" is this number. |
| Dataset version | A short identifier of the snapshot's case content: equal content gives the same identifier, any change a different one (FR-020). |
| Trial | One execution of one case within a run. With one trial per case ([OPEN Q-6]), trials = cases executed. |
| Case status | Per case, from its most recent result in any run: `passed`, `failed`, `error`, or `never_run`. |
| Recall, precision, citation accuracy | Run metrics defined in §10.3. "Citation accuracy" is the task's "grounding pass rate"; the design labels it CITE / Citation. |
| Sensitivity test | A manual check: baseline prompt → changed prompt → deliberately bad prompt, on the same case set; metrics must move predictably (V-3). |
| verify:l06 | The `pnpm verify:l06` script in `server/`: model-free checks that the pipeline works (FR-055). |
| Pre-push gate | A Claude Code `PreToolUse` command hook that runs a fixed check before any `git push` by the agent and denies the push if it fails (FR-057). |

## 4. Current state — verified

- `eval_cases` (workspace_id, owner_kind, owner_id, name, input_diff, input_files, input_meta, expected_output, notes) and `eval_runs` (case_id, ran_at, actual_output, pass, recall, precision, citation_accuracy, duration_ms, cost_usd) exist in the applied migration — `server/src/db/migrations/0000_init.sql:116-140`; `eval_runs.case_id` cascades on case delete — `0000_init.sql:377`; `eval_cases.owner_id` has no foreign key to `agents` — `0000_init.sql:120,376`.
- Drizzle mirrors them — `server/src/db/schema/eval.ts:7-35`. No module reads or writes them: no route file under `server/src/modules/*/routes.ts` mentions eval (16 modules globbed), and a grep of `server/src` outside `vendor/` and `db/` finds no eval code.
- Template contracts: `EvalPerTrace`, `EvalRun` (non-null recall/precision/citation 0..1, per_trace), `EvalOwnerKind ['skill','agent']`, `EvalCase` (expected_output: unknown) — `server/src/vendor/shared/contracts/knowledge.ts:28-63`; `EvalCaseInput`, `EvalRunRecord` (one row per case), `EvalRunResult`, `EvalTrendPoint` (non-null metrics, no version fields), `EvalDashboard` (`alert: string | null`) — `server/src/vendor/shared/contracts/eval-ci.ts:19-89`.
- The eval sections of both vendored copies are textually equal today (client `contracts/eval-ci.ts:19-89`, `knowledge.ts:28-63`), but the files differ elsewhere (import line `eval-ci.ts:3`; recorded drift in `server/Insights.md` 2026-11-27 and 2026-12-13).
- Agents carry `version` and a config snapshot `AgentVersionConfig` {provider, model, system_prompt, output_schema, strategy, ci_fail_on, repo_intel, skills: ids} — `knowledge.ts:213-263`; `GET /agents/:id/versions/:version` returns it — `server/src/modules/agents/routes.ts:134-143`. Link changes bump the version (`agents/service.ts:184,211`); skill deletion bumps affected agents (`skills/service.ts:192`). A skill **body** edit is not shown to bump agent versions (not found in this session).
- Findings store `accepted_at` / `dismissed_at`, file, start/end line, severity, category, title — `server/src/db/schema/reviews.ts:29-49`; the producing agent is on the review (`reviews.agent_id`, `reviews.ts:18`). Accept/dismiss routes — `server/src/modules/reviews/routes.ts:142-149`.
- The review engine `reviewPullRequest(input)` takes system prompt, model, parsed diff, LLM, strategy, skills, optional `prDescription` and `task`, and returns grounded `review`, `dropped` findings with reasons, `tokensIn/Out`, `costUsd` — `reviewer-core/src/review/run.ts:60-164,174`. The grounding gate keeps a finding only if its lines intersect a hunk's new-side range — `reviewer-core/src/grounding.ts:6,33,62,78`.
- A PR's diff comes from `git diff base...head`, falling back to persisted `pr_files.patch` — `server/src/modules/reviews/diff-loader.ts:12-44`; a unified-diff parser exists — `server/src/adapters/git/diff-parser.ts:14`.
- Stale `running` agent runs are reaped at boot — `server/src/app.ts:113-116`. Errors use `{ error: { code, message, details } }`, 422 for validation — `server/src/platform/errors.ts:4`, `app.ts:161-171`.
- Seed agents include "Security Reviewer" — `server/src/db/seed.ts:197`.
- Client: `FindingCard` has only Accept and Dismiss actions — `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx:92-113`. Agent editor tabs are config, skills, context ("Later milestones add Evals / Stats / CI") — `client/src/app/agents/[id]/_components/AgentEditor/constants.ts:10-15`. The sidebar has no Eval Dashboard entry — `client/src/vendor/ui/nav.ts:21-38`, but `activeKeyFor` already maps `/eval*` to `eval` — `client/src/components/app-shell/helpers.ts:35`. The skill editor test asserts "has no Evals tab" — `client/src/app/skills/[id]/_components/SkillEditor/SkillEditor.test.tsx:88-91`.
- Harness: `evals/` package with `skillTask`, `patternMatch` (deterministic) and `llmJudge`, `eval:repeat` / `eval:delta` — `evals/README.md:35-64,422-446`; `evals/skills/unit-testing/` has 2 cases — `unit-testing.cases.ts:24-55`; `.claude/skills/unit-testing/SKILL.md` no longer contains a "comment before every expect" or Zod-fixture rule (grep for `comment|Zod|schema` finds only line 69, unrelated) — consistent with commit 51088ca.
- Hooks: `PreToolUse` on `Bash` runs `pr-self-review-gate.py` (deny = exit 2 + reason on stderr; person-only override env var logged) — `.claude/hooks/pr-self-review-gate.py:29-31,91-100`, `.claude/settings.json:14-23`; `insights-guard.py` is the second example.
- `server/package.json` has `test`, `typecheck` scripts and no `verify:l06` — `server/package.json:7-12`. `server/package.json` may be `skip-worktree` on some clones (`TESTING.md:91`); in this checkout it is tracked normally (`git ls-files -v` → `H`, reported by the implementation-planner); the hand-over confirms `verify:l06` is staged (D-7).
- `eval:repeat` caps trials at 2 — `evals/src/repeat.ts:75,89-91`.
- No `mcp/src` file mentions evals (grep).

### Corrections to the brief or design

| Input says | Code says | Consequence |
|---|---|---|
| SRC-1: "take the schema … from the template" | Template `eval_runs` is one row per case with `case_id` cascade (`0000_init.sql:129-140,377`) | A run over many cases with a frozen snapshot, config and dataset version needs new data (a run-level record and per-case results). Applied migrations are never edited (CLAUDE.md); a new migration is the planner's job. Deleting a case must not delete history (FR-006), so the cascade cannot be the history link. |
| Template `EvalTrendPoint`, `EvalRun` metrics are non-null numbers | Recall or precision has no defined value when its denominator is 0 (§10.3) | Run-level metrics become nullable in the new contracts (§9.1). |
| Template `EvalDashboard.alert` is a server string | UI copy must be translatable (`client/AGENTS.md`, client Insights 2026-12-01 i18n) | The alert becomes a structured value rendered by the client (§9.1 `EvalAlert`). |
| SRC-5 "Promote v7"; SRC-2 "Learn", "Reply to author"; SRC-6 "Stats", "CI" tabs | None exists (`FindingCard.tsx:92-113`, `AgentEditor/constants.ts:11-15`) | Non-goals (§2). |
| SRC-7 "Files" input tab | `EvalCaseInput.input_files: unknown` and the engine has no slot for extra file contents (`run.ts:60-136`) | Files tab is a read-only list of the files in the diff [OPEN Q-12]. |
| SRC-1 extras: "two example hooks in the template" | `.claude/hooks/` has three scripts; the two registered `PreToolUse` command hooks are `insights-guard.py` and `pr-self-review-gate.py` (`settings.json:3-24`) | The pre-push gate follows those two. |

## 4a. Module breakdown

| Module | Owns in this feature | Consumes | FRs |
|---|---|---|---|
| server | Case CRUD and validation, draft-from-finding, eval run lifecycle (snapshot, execution, scoring, aggregation), dashboards, alert, seed cases, `verify:l06` script and its checks | reviewer-core `reviewPullRequest` (unchanged public API), agents, skills, findings, PR diff loading, LLM providers | FR-001..FR-006, FR-009, FR-012, FR-019..FR-033, FR-043, FR-045, FR-046, FR-054..FR-056, FR-065, FR-066 |
| client | Turn-into-eval-case action, Case Editor, agent editor Evals tab, Eval Dashboard and agent detail, compare modal, trend chart | IF-1..IF-10 | FR-007, FR-008, FR-010..FR-018, FR-032, FR-034..FR-045, FR-047..FR-053, FR-066 |
| shared (both vendored copies) | New and extended eval contracts (§9.1), identical in both copies | — | NFR-011 |
| claude-harness (`.claude/`) | Pre-push command hook, its registration, the restored unit-testing skill rules | `server` `verify:l06` | FR-057..FR-061, FR-064 |
| evals | 3–4 unit-testing skill cases, the regression series, the `eval:repeat` trial cap | `.claude/skills/unit-testing/SKILL.md` | FR-062..FR-064, FR-067, FR-068 |
| CI (server-unit workflow) | Path filter covering the files `verify:l06` reads | — | FR-069 |
| reviewer-core | No change expected (engine consumed as is) [OPEN Q-3] | — | — |

```mermaid
sequenceDiagram
  actor U as User
  participant C as client
  participant S as server
  participant RC as reviewer-core
  participant L as LLM provider
  U->>C: Turn into eval case (accepted finding)
  C->>S: IF-5 POST /findings/:id/eval-case-draft
  S-->>C: EvalCaseDraft (not saved)
  U->>C: review, Save
  C->>S: IF-2 POST /agents/:id/eval-cases
  U->>C: Run all evals
  C->>S: IF-6 POST /agents/:id/eval-runs
  S-->>C: 202 EvalRunSummary(status running)
  loop each snapshot case
    S->>RC: reviewPullRequest(snapshot config, case diff)
    RC->>L: review call(s)
    L-->>RC: findings
    RC-->>S: grounded + dropped findings, cost
    S->>S: mechanical scoring (no LLM)
  end
  C->>S: IF-8 GET /eval-runs/:id (poll 2 s)
  S-->>C: EvalRunDetail(status completed, metrics)
```

Rollout order and compatibility: new migration (existing eval tables hold no rows written by code, so no backfill) → both `@devdigest/shared` copies with identical eval contracts → server routes → client → seed cases → `verify:l06` → hook registration (last, so the gate's command exists before it is enforced). No `mcp/` or `e2e/` consumer.

## 5. User stories

### US-1 Run an agent on its fixed set and read the metrics (P1)
As a user tuning a review agent, I want to run it on its saved cases and see recall, precision, citation accuracy, invalid citations and per-case status, so that I know how good the current configuration is.
- **Goal:** G-1, G-3 · **Source:** SRC-1 scenarios 3, 4, 6; SRC-6
- **Why P1:** without a run and metrics nothing else has value; with the seeded cases it is demoable alone.
- **Independent test:** seeded Security Reviewer with ≥ 8 cases and a stubbed LLM → Evals tab → Run all evals → metric cards and case rows show values; the run record shows model, agent version, dataset version, cost (V-4).
- **Scenarios:** AC-1..AC-17, AC-26, AC-27, AC-30, AC-31, AC-40, AC-41, AC-44..AC-46

### US-2 Turn a finding into an eval case (P2)
As a user triaging findings, I want an accepted finding to become a `must_find` case and a dismissed one a `must_not_flag` case that I review before saving, so that the set grows from real outcomes.
- **Goal:** G-2 · **Source:** SRC-1 scenario 1, "Possible implementation" bullet 2, AC "a case created from a finding can be reviewed before saving"; SRC-2
- **Independent test:** accept a finding → Turn into eval case → editor prefilled → Save → case appears in the agent's Evals tab.
- **Scenarios:** AC-18..AC-21

### US-3 Compare two runs (P2)
As a user who changed an agent, I want to open the run history and compare two runs side by side, including the prompt diff, so that I can tell what the change did.
- **Goal:** G-1, G-3 · **Source:** SRC-1 scenario 5; SRC-4; SRC-5
- **Independent test:** two full runs with different prompts → select both → Compare → deltas and prompt diff.
- **Scenarios:** AC-37, AC-38, AC-45, AC-47

### US-4 See all agents' eval status on one dashboard (P2)
As a user with several agents, I want an Eval Dashboard in the sidebar with each agent's latest run and a recent-runs list, so that I see regressions without opening each agent.
- **Goal:** G-1 · **Source:** SRC-1 "Possible implementation" bullet 6; SRC-3; SRC-4
- **Independent test:** two agents with runs → sidebar Eval Dashboard → cards and recent runs; open one agent → detail page.
- **Scenarios:** AC-32..AC-36

### US-5 View, edit and author cases in the Case Editor (P2)
As a user, I want to view and edit a saved expectation, and to create a case by pasting a diff and choosing the expectation, file and line range, so that incidents from other PRs and edge cases the agent misses today get into the set.
- **Goal:** G-2 · **Source:** SRC-1 scenario 2, extra "Case Editor"; SRC-7
- **Independent test:** New eval case → paste diff → add a `must_find` expectation → Save with Run on save → row shows its status.
- **Scenarios:** AC-15, AC-22..AC-25, AC-28, AC-29, AC-42

### US-6 Read metric trends over runs (P3)
As a user, I want a chart of recall, precision and citation accuracy per run with model, prompt version, dataset version, cost and trials in the tooltip, and a warning when runs used different case sets, so that I don't compare unlike runs.
- **Goal:** G-1, G-3 · **Source:** SRC-1 extra "trends"; SRC-4 METRIC TREND
- **Independent test:** three full runs, one with an extra case → chart shows three points, the warning, and the tooltip fields.
- **Scenarios:** AC-39

### US-7 Prove the pipeline mechanically and gate pushes on it (P2)
As the developer, I want `pnpm verify:l06` to check the pipeline without a model, and Claude Code to be unable to `git push` while it is red, so that a regression cannot be pushed by the agent.
- **Goal:** G-4 · **Source:** SRC-1 "Check: pnpm verify:l06", extra "hard gate before git push"
- **Independent test:** `cd server && pnpm verify:l06` green; in a Claude Code session with a deliberately failing check, a `git push` attempt is denied with the reason (V-7).
- **Scenarios:** AC-12, AC-43, V-2, V-7, V-8

### US-8 Eval my own skill and catch a removed rule (P3)
As the developer, I want 3–4 real cases for my unit-testing skill, mechanical checks where a substring settles it and an LLM judge only where meaning matters, so that removing an important rule shows as a regression over several trials and restoring it turns the eval green.
- **Goal:** G-5 · **Source:** SRC-1 extra "eval of own skill"; SRC-10
- **Independent test:** `eval:repeat` series with the rules removed vs restored, `eval:delta` shows the drop and recovery (V-9).
- **Scenarios:** V-9

## 6. Functional requirements

Strength: MUST unless SHOULD/MAY is written.

| ID | Requirement (EARS) | Module | Story / goal | Source | Verified by |
|---|---|---|---|---|---|
| FR-001 | THE SYSTEM SHALL store eval cases per agent in the user's workspace with name, input diff, optional PR meta (title, description) and an ordered list of expectations (§9.1 `EvalExpectation`). | server | US-5 | SRC-1 intro "cases live in Postgres"; SRC-9 | AC-15, AC-16 |
| FR-002 | IF a case payload has an empty or over-long name, a name already used by another case of the same agent (case-insensitive), a diff that parses to 0 files, an expectation whose file is not in the diff, `start_line` < 1 or `end_line` < `start_line`, or exceeds a limit in §9.3, THEN THE SYSTEM SHALL reject it (409 `duplicate_case_name` for the name, 422 with the §9.2 code otherwise) and save nothing. | server | US-5 | derived: FR-001; SRC-7 "Name *" | AC-15 |
| FR-003 | IF a `must_find` expectation's line range does not intersect any hunk's new-side range of its file in the case diff, THEN THE SYSTEM SHALL reject the case with 422 `expectation_outside_diff` (the grounding gate would drop any finding there, so the case could never pass). | server | US-5 | derived: FR-025; `grounding.ts:6,33` | AC-15 |
| FR-004 | IF a case payload has `owner_kind` other than `agent`, THEN THE SYSTEM SHALL reject it with 422 `unsupported_owner_kind`. | server | US-5 | D-2 | AC-15 |
| FR-005 | THE SYSTEM SHALL list an agent's cases with, per case, its case status, expected must_find count, the number of grounded findings in its latest result, and the latest result's time. | server | US-1 | SRC-6 "expected 1 finding, got 1", "never run" | AC-16 |
| FR-006 | WHEN a case is updated or deleted THE SYSTEM SHALL leave every stored run result unchanged; a result of a deleted case keeps its snapshot name and is marked `case_deleted: true`. | server | US-5 | SRC-1 "A run freezes a snapshot of the cases" | AC-10, AC-28 |
| FR-007 | THE expanded FindingCard SHALL show a "Turn into eval case" action after Accept and Dismiss. | client | US-2 | SRC-2; SRC-1 "Possible implementation" bullet 2 | AC-20 |
| FR-008 | WHILE a finding is neither accepted nor dismissed, THE "Turn into eval case" action SHALL be disabled with the hint "Accept or dismiss the finding first", and the server SHALL answer a draft request with 409 `finding_not_triaged` [OPEN Q-1: default — untriaged findings cannot become cases]. | client, server | US-2 | SRC-1 bullet 2 (accepted → must_find, dismissed → must_not_flag) | AC-19, AC-20 |
| FR-009 | WHEN the user asks for a draft from a finding THE SYSTEM SHALL return an unsaved `EvalCaseDraft`: owner = the agent that produced the finding, name = kebab-case slug of the finding title (suffix `-2`, `-3` … if taken), PR meta = the PR's title and description, input diff = the unified diff text of the finding's file in that PR [OPEN Q-10: default — only that file], one expectation with the finding's file, lines, severity, category and title, of kind `must_find` if accepted or `must_not_flag` if dismissed. | server | US-2 | SRC-1 bullet 2 | AC-18, AC-19 |
| FR-010 | WHEN a draft arrives THE client SHALL open the Case Editor prefilled with it, and THE SYSTEM SHALL persist nothing until the user presses Save. | client | US-2 | SRC-1 AC "can be reviewed before saving" | AC-18, AC-21 |
| FR-011 | WHERE the draft's expectation is `must_not_flag`, THE Case Editor SHALL keep Save disabled until the user ticks "Confirm: this location must not be flagged". | client | US-2 | SRC-1 bullet 2 "a draft must_not_flag the user confirms" | AC-21 |
| FR-012 | IF the diff of the finding's file cannot be loaded (no clone and no stored patch, or the file is no longer in the PR), THEN THE SYSTEM SHALL return the draft with an empty input diff and the warning `diff_unavailable`, and THE Case Editor SHALL show "The diff for this file is not available — paste it in the Diff tab". | server, client | US-2 | derived: FR-009; `diff-loader.ts:19-29`; server Insights 2026-11-27 (seeded PRs without patches) | AC-19 |
| FR-013 | THE Case Editor SHALL show: Name (required), Input tabs Diff (editable), Files (read-only list of files in the diff with +/− counts) [OPEN Q-12], PR meta (title, description), an Expected output JSON editor with a validity badge, "+ Finding skeleton", a last-run panel ("Last run passed · expected N finding(s), got M · duration · cost", or "Never run"), a "Run on save" toggle, and Cancel / Run case / Save. | client | US-5 | SRC-7 | AC-22 |
| FR-014 | WHEN the user presses "New eval case" THE client SHALL open the Case Editor empty for the current agent, with one `must_find` skeleton in Expected output. | client | US-5 | SRC-6; SRC-1 extra "Case Editor" | AC-22 |
| FR-015 | THE Case Editor SHALL validate the draft as the user types with the same rules as FR-002/FR-003 and show one badge: "valid JSON" (passes), "invalid JSON", or the first rule violation (e.g. "expectation 1: file is not in the diff"); Save is disabled unless valid. The server's answer remains authoritative and its 422/409 is shown inline in the editor. | client | US-5 | SRC-7 "valid JSON" badge; derived: FR-002 | AC-22 |
| FR-016 | WHERE "Run on save" is on, WHEN Save succeeds THE client SHALL start a single-case run of the saved case (FR-033). | client | US-5 | SRC-7 | AC-23 |
| FR-017 | THE "Run case" button SHALL be enabled only for a saved case without unsaved changes, and SHALL start a single-case run. | client | US-5 | SRC-7 | AC-23 |
| FR-018 | THE Case Editor SHALL keep its draft while the user switches Input tabs, and WHEN the user presses Cancel or closes the modal with unsaved changes it SHALL ask "Discard unsaved changes?" before closing. | client | US-5 | client Insights 2026-12-02 (draft lost on tab switch) | AC-24 |
| FR-019 | WHEN the user starts an eval run (IF-6) THE SYSTEM SHALL freeze a snapshot of the selected cases and of the config snapshot, record start time and dataset version, and answer 202 with the run summary in status `running`. | server | US-1 | SRC-1 "POST /agents/:id/eval-runs. A run freezes a snapshot of the cases and the configuration version" | AC-10, AC-13 |
| FR-020 | THE SYSTEM SHALL set the dataset version to `ds-` + 8 lowercase hex characters derived from the snapshot's case content (names, diffs, PR meta, expectations; order-independent), so identical content gives the identical version [OPEN Q-5]. | server | US-1 | SRC-1 scenario 6, AC "a run stores dataset version" | AC-11 |
| FR-021 | THE SYSTEM SHALL execute each snapshot case through the review engine with the config snapshot (system prompt, model, provider, strategy, effective skills), the case diff, the PR title as task line and the PR description as PR description, and without repo-intel, project context, memory or PR intent. | server | US-1 | SRC-1 "run the agent on the fixed set"; derived: FR-019 | AC-13, AC-45 |
| FR-022 | WHILE a run is in progress THE SYSTEM SHALL use only its snapshot, so case edits, case deletions and agent config changes after start do not affect that run. | server | US-1 | SRC-1 verify test "changing a case after start does not affect that run" | AC-10 |
| FR-023 | IF a run of the same agent is already `running`, THEN THE SYSTEM SHALL reject a new run with 409 `eval_run_in_progress`. | server | US-1 | derived: FR-019 (one comparable run at a time) | AC-14 |
| FR-024 | IF the run would contain no case (agent has none, or `case_ids` names a case not owned by the agent), THEN THE SYSTEM SHALL reject it with 422 `no_eval_cases` (resp. 404 for a foreign case id). | server | US-1 | derived: FR-019 | AC-14 |
| FR-025 | THE SYSTEM SHALL score each case result mechanically by the match rule (§3, §10.3) without any LLM call [OPEN Q-3: default — scoring is a pure server-side function; option reviewer-core]. | server | US-1 | SRC-1 "Score in code by the rule same file + overlapping line range", AC "mechanical scoring makes no LLM calls" | AC-1..AC-9 |
| FR-026 | WHEN a case finishes THE SYSTEM SHALL store its result: status, the grounded findings with their match label (`must_find`, `must_not_flag`, `none`), matched / total must_find, must_not_flag hits, invalid citations, duration and cost. | server | US-1 | SRC-1 scenario 4; SRC-7 last-run panel | AC-13, AC-31 |
| FR-027 | WHEN all cases of a run have finished THE SYSTEM SHALL store the run's recall, precision, citation accuracy, invalid citations, cases passed / total / errored, trials, cost and duration as defined in §10.3 [OPEN Q-2: precision counts only labelled findings]. | server | US-1 | SRC-1 intro "recall, precision and grounding pass rate", scenario 4 | AC-3, AC-6, AC-7, AC-13 |
| FR-028 | IF a case execution fails (LLM unavailable or error, timeout, invalid model output after the engine's retries), THEN THE SYSTEM SHALL mark that case result `error` with a reason code (§9.2), exclude it from the metrics, count it in `cases_errored`, and continue with the next case. | server | US-1 | derived: FR-021; server Insights 2026-12-01 (failure is state, not a crash) | AC-31 |
| FR-029 | IF every case of a run ends in `error`, THEN THE SYSTEM SHALL set the run `failed` with the first reason code; otherwise the run ends `completed`. | server | US-1 | derived: FR-028 | AC-31 |
| FR-030 | WHEN the server starts and finds eval runs still `running`, THEN THE SYSTEM SHALL set them `failed` with reason `interrupted`. | server | US-1 | derived: FR-019; `app.ts:113-116` (same rule for agent runs) | AC-30 |
| FR-031 | THE SYSTEM SHALL return a run's detail: summary, config snapshot (including system prompt and skills with versions) and per-case results with their snapshot expectations. | server | US-3 | SRC-5 prompt diff; SRC-1 scenario 6 | AC-13, AC-47 |
| FR-032 | WHILE a run is `running`, THE run summary SHALL report `cases_done`, and THE client SHALL poll it every 2 s until it is `completed` or `failed`, then refresh the affected views. | server, client | US-1 | derived: FR-019 | AC-13, AC-27 |
| FR-033 | WHEN a run is started with exactly one `case_ids` entry THE SYSTEM SHALL record it with scope `case`; such runs update case status but are excluded from history, trends, deltas, alerts and dashboard metrics [OPEN Q-4]. | server | US-5 | SRC-6 row "run" action; SRC-7 "Run case" | AC-25 |
| FR-034 | THE agent editor SHALL have an "Evals" tab after "Context", addressable as `?tab=evals`. | client | US-1 | SRC-6; SRC-1 bullet "Add an Evals tab in AgentEditor" | AC-26 |
| FR-035 | THE Evals tab SHALL show EVAL METRICS cards for the latest full run — Recall, Precision, Citation accuracy (with delta in points vs the immediately previous completed full run, hidden when the delta is null per FR-066) and Traces passed "P/T" — and a "View full dashboard →" link to the agent's dashboard page. | client | US-1 | SRC-6 | AC-26 |
| FR-036 | THE Evals tab SHALL list the agent's cases under "Eval cases · P / N passing", each row with a status icon and text label, the name, "expected N finding(s), got M" or "never run", a chip ("SEVERITY · category" of the first must_find expectation, "must not flag", or "empty []" for a no-findings case), and Run, Edit, Delete actions. | client | US-1 | SRC-6 | AC-26 |
| FR-037 | WHEN the user presses "Run all evals" THE client SHALL start a full run, and WHILE it runs the button SHALL be disabled and read "Running k/N". | client | US-1 | SRC-6 | AC-27 |
| FR-038 | THE Evals tab SHALL show the agent's run history (the RECENT RUNS table of FR-044) with the same Compare behaviour (FR-047..FR-049). | client | US-3 | SRC-1 "Evals tab: case list, history and comparison of two runs" | AC-26, AC-37 |
| FR-039 | WHEN the user deletes a case THE client SHALL ask for confirmation and then remove it. | client | US-5 | SRC-6 delete action | AC-29 |
| FR-040 | THE sidebar SKILLS LAB group SHALL contain "Eval Dashboard" (after Conventions) linking to `/eval`, active on `/eval` and `/eval/<agentId>`. | client | US-4 | SRC-3; SRC-1 "Eval Dashboard in the left sidebar" | AC-32 |
| FR-041 | THE Eval Dashboard SHALL show one card per agent that has ≥ 1 case or ≥ 1 run: name, model chip, "Last run vN · date time · P/T pass" (or "No runs yet"), a recall sparkline of its last 10 full runs, and RECALL / PREC / CITE of its latest full run; a card opens the agent's dashboard page. | client, server | US-4 | SRC-3 | AC-32, AC-33 |
| FR-042 | THE Eval Dashboard SHALL show "Recent eval runs · all agents": the 20 newest full runs with agent, ran at, version, recall / precision / citation bars with percentages, pass P/T, and status when not completed. | client, server | US-4 | SRC-3 | AC-32 |
| FR-043 | WHEN the user presses "Run all agents" THE SYSTEM SHALL start a full run for every agent with ≥ 1 case and no running run, and report the started runs and the skipped agents with their reason; the client shows "Started N runs · skipped M". | server, client | US-4 | SRC-3 "Run all agents" | AC-34 |
| FR-044 | THE agent dashboard page (`/eval/<agentId>`) SHALL show: back link "All agents", name and model chip, "Regression harness · N runs on the M-case set", an agent selector, a range selector (7 / 30 / 90 days, default 30), "Run eval", the alert banner (FR-045), metric cards with delta and sparkline, the METRIC TREND chart (FR-051) and the RECENT RUNS table (checkbox, ran at, version, recall, precision, citation, invalid citations, pass, cost, status). | client | US-4 | SRC-4 | AC-36 |
| FR-045 | WHEN the latest completed full run and the immediately previous completed full run have the same dataset version and any metric of the latest is at least 0.02 lower, THE SYSTEM SHALL return a `regression` alert listing each changed metric with its delta, shown as a warning banner ("Precision dipped 2 pts on v7 — recall and citation both up") [OPEN Q-11]. | server, client | US-4 | SRC-4 banner | AC-35, AC-36 |
| FR-066 | WHEN the latest and the immediately previous completed full runs have different dataset versions THE SYSTEM SHALL return a `dataset_changed` alert with every `EvalDashboard.delta` field null (Evals tab and dashboard cards then hide their deltas), shown as an info banner "Case set changed since vN — deltas are not comparable". | server, client | US-4 | SRC-1 trends "do not compare … different case sets without an explicit warning" | AC-35 |
| FR-046 | THE agent dashboard data SHALL include only full runs that started within the selected range. | server | US-4 | SRC-4 "30 days" | AC-35 |
| FR-047 | THE RECENT RUNS table SHALL enable "Compare" only when exactly 2 runs are selected, and SHALL disable the other checkboxes while 2 are selected. | client | US-3 | SRC-4 "2 selected", Compare | AC-37 |
| FR-048 | WHEN the user presses Compare THE client SHALL open "Compare runs · vA → vB" (older → newer by start time) with: Recall, Precision, Citation (old → new, delta in points), Cost (old → new, delta in $), invalid citations old → new, the SYSTEM PROMPT DIFF (removed and added lines marked, or "System prompt unchanged"), other config differences (provider, model, strategy, skills with versions), and the cases whose status changed between the runs. | client | US-3 | SRC-5; SRC-1 scenario 5 | AC-38, AC-47 |
| FR-049 | IF the two compared runs have different dataset versions, THEN THE compare modal SHALL show "These runs used different case sets (ds-… vs ds-…); deltas are not directly comparable". | client | US-3 | SRC-1 trends "do not compare points with different case sets without an explicit warning" | AC-38 |
| FR-050 | THE eval views SHALL show each run's invalid-citation count next to its citation accuracy (metric card subtitle, recent-runs tables, compare modal). | client | US-1 | SRC-1 scenario 4 "the number of invalid citations" | AC-26, AC-38 |
| FR-051 | THE METRIC TREND chart SHALL plot recall, precision and citation accuracy per completed full run in the range, chronologically, with a legend. | client | US-6 | SRC-1 extra "trends"; SRC-4 | AC-39 |
| FR-052 | WHEN the user hovers or focuses a trend point THE chart SHALL show date, agent version, model, dataset version, cost and number of trials, plus the three values. | client, server | US-6 | SRC-1 extra "trends" tooltip | AC-39 |
| FR-053 | IF the plotted runs have more than one dataset version, THEN THE chart SHALL break the lines where the dataset version changes and show "These runs used N different case sets — compare points only within one set". | client | US-6 | SRC-1 extra "trends" | AC-39 |
| FR-054 | THE seed SHALL give the seeded Security Reviewer at least 8 curated cases — ≥ 5 `must_find`, ≥ 2 `must_not_flag`, ≥ 1 no-findings case — and re-running the seed SHALL not duplicate them; secret-like strings in seed diffs are obviously fake [ASSUMPTION A-4]. | server | US-1 | SRC-1 AC "at least 8 curated cases" | AC-40 |
| FR-055 | THE server package SHALL provide `pnpm verify:l06`, which runs, without any model, network or API key, the scoring tests, the snapshot-isolation test, the contract-identity test, the optional migration/route integration test (self-skips without Docker), the hook pass-through test and a check that `specs/eval-pipeline.md` exists [OPEN Q-8: typecheck not included by default]. | server | US-7 | SRC-1 "Check: pnpm verify:l06" | V-2, V-10 |
| FR-056 | THE verify:l06 checks SHALL include: must_find counts on same file + overlapping lines; must_not_flag lowers precision; scoring makes no LLM call; a run uses its frozen snapshot; the server and client eval contracts are identical. | server | US-7 | SRC-1 "Tests must cover" | AC-1, AC-3, AC-5, AC-10, AC-12 |
| FR-057 | WHEN Claude Code is about to run a Bash command that invokes `git push` (also in compound commands and with `git -C <dir>` or options before `push`), THE pre-push gate SHALL run the fixed command `pnpm verify:l06` in `server/` and deny the call (exit 2, reason on stderr) if it fails, cannot start, or exceeds the gate's internal timeout [ASSUMPTION A-2: a hook that exceeds the settings timeout does not block, so the gate times out first]; it allows the call (exit 0) only if the check passes. | claude-harness | US-7 | SRC-1 extra "hard gate": "runs a fixed test command and returns deny when the check fails" | V-7, V-8 |
| FR-058 | THE pre-push gate SHALL return allow immediately, without running any check, for every other tool call and every Bash command that does not invoke `git push`. | claude-harness | US-7 | derived: FR-057 | AC-43 |
| FR-059 | THE pre-push gate SHALL never build or execute a command from tool input or repository content, never print environment variables, and SHALL put in its deny reason at most the last 20 lines of the check's output with secret-like tokens redacted. | claude-harness | US-7 | SRC-1 "must not execute arbitrary text from a PR or print secrets" | V-8 |
| FR-060 | THE pre-push gate SHALL be registered as a `PreToolUse` command hook for `Bash` in the project settings, next to the existing hooks, written in the same way as `pr-self-review-gate.py`. | claude-harness | US-7 | SRC-1 "read them and write yours the same way"; SRC-10 | V-8 |
| FR-061 | WHERE a person started Claude Code with `PRE_PUSH_GATE_ACCEPT_RISK="<reason>"`, THE pre-push gate SHALL allow a failing push and append the time, command class and reason to a local log [OPEN Q-7]. | claude-harness | US-7 | SRC-10 (`pr-self-review-gate.py:91-100` pattern) | V-8 |
| FR-062 | THE unit-testing skill eval SHALL have 3–4 real cases, with at least one practice targeting each removed rule: "a comment states the expected behaviour before every expect" and "LLM fixtures satisfy the output Zod schema". | evals | US-8 | SRC-1 extra "own skill eval"; commit 51088ca | V-9 |
| FR-063 | THE unit-testing cases SHALL check by deterministic substring (grounding) whatever a substring settles (e.g. `vi.useFakeTimers`, absence of `toMatchSnapshot`) and use the LLM judge only for practices that need semantic judgement. | evals | US-8 | SRC-1 "mechanical checks with an LLM judge only where semantic judgement is needed" | V-9 |
| FR-064 | THE regression SHALL be shown by a series of ≥ 3 trials with the two rules removed (run before the restore) and ≥ 3 trials with them restored (run after), and the restored `SKILL.md` SHALL be the version that ships in this PR. | evals, claude-harness | US-8 | SRC-1 "show the regression over a series of trials, and restore the green version"; D-8 | V-9 |
| FR-067 | THE `eval:repeat` command SHALL accept up to 5 trials per run (today capped at 2, `evals/src/repeat.ts:75`), so FR-064's ≥ 3-trial series is possible. | evals | US-8 | D-8 | V-9 |
| FR-068 | THE new unit-testing eval cases SHALL use a pass threshold of 0.8, while the two existing cases keep 1.0, because the skills CI job is blocking and one flaky judged run must not block the PR. | evals | US-8 | D-9 | V-9 |
| FR-069 | THE server-unit CI workflow SHALL also run when `client/src/vendor/shared/**`, the pre-push gate script (`.claude/hooks/pre-push-gate.py` or its final path) or `specs/eval-pipeline.md` change, because `verify:l06` tests read them. | server (CI) | US-7 | D-10 | V-10 |
| FR-065 | WHEN an agent is deleted THE SYSTEM SHALL delete its eval cases and eval runs. | server | US-1 | derived: FR-001; `0000_init.sql:120` (no FK from `owner_id`) | AC-41 |

## 7. Non-functional requirements

| ID | Category | Requirement | Threshold | Verification (method · conditions · observable) | Source / goal |
|---|---|---|---|---|---|
| NFR-001 | Security / tenancy | Every eval read and write is scoped to the caller's workspace | 0 rows of another workspace; foreign ids → 404 | Test, integration: AC-17 | server AGENTS rule "repository methods take workspaceId"; G-3 |
| NFR-002 | Untrusted content | Case diffs, PR meta and finding text are untrusted: they reach the engine only through its delimited diff / description slots and are rendered as plain text, never HTML | 0 HTML elements created from case content | Test, client unit: AC-42; Inspection: engine inputs per FR-021 | checklist §5a; G-2 |
| NFR-003 | Privacy & logging | Eval logs carry ids, counts, status, model, cost and durations only — never diff, prompt, PR meta or finding text | 0 occurrences of a marker string from the case diff or prompt in captured logs | Test, server unit: AC-44 | server Insights 2026-12-05 (content-free logs); G-3 |
| NFR-004 | LLM cost & tokens | Scoring adds no LLM call; a run makes exactly one engine review per trial | LLM calls in scoring = 0; engine reviews per run = trials | Test, server unit: AC-5; Measurement: V-14 records the cost of one seeded 8-case run | SRC-1 AC "no LLM calls"; G-1 |
| NFR-005 | Performance | Eval read endpoints stay responsive | p95 ≤ 300 ms for IF-1, IF-7, IF-8, IF-9 with 50 cases and 200 runs of 50 results each | Measurement: V-1 | derived: FR-041..FR-046 |
| NFR-006 | Scale & limits | Inputs and lists are bounded | the limits in §9.3 | Test, integration: AC-15, AC-32 (20 recent runs) | derived: FR-002 |
| NFR-007 | Reliability | A failing case or a crashed server never leaves a run `running` forever or crashes the process | 0 runs `running` after boot; process stays up when a case throws | Test: AC-30, AC-31 | server Insights 2026-12-01 (unhandled rejection) |
| NFR-008 | Accessibility | New UI is keyboard-operable and labelled: run checkboxes named "Select run vN, <date time>", icon buttons named ("Run case stripe-key-leak", "Edit …", "Delete …"), modals trap focus and close on Esc, pass/fail uses icon + text not colour alone, the trend chart has a text summary | every interactive element reachable by Tab and has an accessible name | Test, client unit: AC-37; Inspection / demonstration: V-11 | client Insights 2026-12-02 (unlabelled Checkbox) |
| NFR-009 | i18n | All new copy in `client/messages/en`; percentages, dates and costs formatted by locale helpers; cost uses the existing cost format | 0 hard-coded user-facing strings in new client code | Inspection: V-12 | client AGENTS rule; client Insights 2026-12-01 |
| NFR-010 | Observability | Run lifecycle is diagnosable from logs: run started (run id, agent id, version, cases), case finished (status, reason code, duration, cost), run finished / failed (reason code) | each lifecycle event present once per run / case | Inspection: V-13 | derived: FR-028..FR-030 |
| NFR-011 | Compatibility | Eval contracts are identical in both `@devdigest/shared` copies; client imports from shared are type-only; applied migrations untouched; no `mcp/` or `e2e/` consumer breaks | contract-identity test passes; `git diff` shows no change to applied migration files | Test, server unit: AC-12; Inspection: V-10 | CLAUDE.md cross-module rules; client Insights 2026-12-02 (runtime value import) |
| NFR-012 | Data retention | Runs and results are kept until their agent is deleted; deleting a case keeps run snapshots | — | Test, integration: AC-28, AC-41 | derived: FR-006, FR-065 |
| NFR-013 | Testability | Every AC runs without a live LLM, GitHub or network; `verify:l06` is green offline without API keys | `verify:l06` wall time ≤ 120 s on the dev laptop, offline, both with Docker stopped (integration test skipped) and with Docker running (then it includes only one small integration test: migrations apply + eval routes respond), so it fits the pre-push gate's 150 s internal timeout | Measurement: V-2 | SRC-1 "checks, WITHOUT a model" |
| NFR-014 | Performance (harness) | The pre-push gate costs nothing for other commands and is bounded for pushes | non-push calls: no check started; push: internal timeout 150 s, settings timeout 180 s | Inspection + measurement: V-8, V-15 | derived: FR-057, FR-058 |

**Considered, not applicable:** none — every category in checklist §5a maps to an NFR above.

## 8. Key entities & data

| Entity | Represents | Key attributes (type, nullability) | Relations |
|---|---|---|---|
| Eval case | A test for one agent | id; workspace; owner_kind = `agent`; owner_id (agent); name (string 1–80); input_diff (string); pr_meta {title?, description?}; expectations (EvalExpectation[] 0–20); source_finding_id (nullable) | belongs to one agent; deleted with it (FR-065) |
| Eval run | One execution over a snapshot | id; workspace; agent_id; scope (`all`/`case`); status (`running`/`completed`/`failed`); started_at; finished_at (nullable); config snapshot {provider, model, system_prompt, strategy, agent_version, skills [{name, version}]}; dataset_version; cases_total, cases_done, cases_passed, cases_errored, trials; recall, precision, citation_accuracy (nullable 0..1); invalid_citations; cost_usd (nullable); duration_ms (nullable); error (reason code, nullable) | belongs to one agent; has many case results |
| Eval case result | One trial of one case in a run | run; case id (may refer to a deleted case); snapshot of name, diff, pr_meta, expectations; status (`passed`/`failed`/`error`); findings [{file, start_line, end_line, severity, category, title, match}]; matched_must_find, must_find_total, must_not_flag_hits, invalid_citations; cost_usd (nullable); duration_ms; error (reason code, nullable) | belongs to one run |

Lifecycle: the existing `eval_cases` / `eval_runs` tables hold no rows written by code (§4), so there is no backfill. Runs are kept until their agent is deleted (NFR-012). How runs and results are stored (new tables or columns, migration) is left to the implementation-planner.

## 9. Contracts & module interaction

### 9.1 Interfaces

All endpoints are workspace-scoped (NFR-001), use the server's error body `{ error: { code, message, details } }` (`errors.ts:4`) and are typed by contracts that exist identically in both `@devdigest/shared` copies (NFR-011).

Shared types (owner: shared contracts, both copies):

| Type | Fields (type, nullability) | Template relation |
|---|---|---|
| `EvalExpectation` | kind: `must_find` \| `must_not_flag`; file: string; start_line: int ≥ 1; end_line: int ≥ start_line (defaults to start_line when omitted); severity?: Severity; category?: FindingCategory; title?: string | new; replaces `expected_output: unknown` with `EvalExpectation[]` |
| `EvalPrMeta` | title?: string ≤ 300; description?: string ≤ 10 000 | new; carried in `input_meta` |
| `EvalCase` | id; owner_kind; owner_id; name; input_diff; input_meta: EvalPrMeta \| null; expected_output: EvalExpectation[]; notes?: string \| null; source_finding_id: string \| null | template `EvalCase`, tightened |
| `EvalCaseInput` | name; input_diff; input_meta?; expected_output: EvalExpectation[]; notes?; source_finding_id?; owner_kind: `agent` (owner_id from the path) | template `EvalCaseInput`, tightened |
| `EvalCaseListItem` | EvalCase + status: `passed`\|`failed`\|`error`\|`never_run`; got: int \| null; last_ran_at: string \| null; last_duration_ms: int \| null; last_cost_usd: number \| null | new |
| `EvalCaseDraft` | owner_id; name; input_diff; input_meta; expected_output: EvalExpectation[1]; source_finding_id; warnings: (`diff_unavailable`)[] | new |
| `EvalConfigSnapshot` | provider; model; system_prompt; strategy; agent_version: int; skills: {name, version}[] | new (subset of `AgentVersionConfig` + skill versions) |
| `EvalRunSummary` | id; agent_id; agent_name; scope; status; started_at; finished_at \| null; agent_version; provider; model; dataset_version; cases_total; cases_done; cases_passed \| null; cases_errored; trials; recall \| null; precision \| null; citation_accuracy \| null; invalid_citations \| null; cost_usd \| null; duration_ms \| null; error \| null | new (run-level; supersedes per-case `EvalRunRecord` for this feature) |
| `EvalCaseResult` | case_id; case_name; case_deleted: boolean; expectations: EvalExpectation[]; status: `passed`\|`failed`\|`error`; findings: {file, start_line, end_line, severity, category, title, match: `must_find`\|`must_not_flag`\|`none`}[]; matched_must_find; must_find_total; must_not_flag_hits; invalid_citations; cost_usd \| null; duration_ms \| null; error \| null | new |
| `EvalRunDetail` | EvalRunSummary + config: EvalConfigSnapshot + results: EvalCaseResult[] | new |
| `EvalTrendPoint` | run_id; ran_at; agent_version; model; dataset_version; trials; recall \| null; precision \| null; citation_accuracy \| null; pass_rate \| null; invalid_citations \| null; cost_usd \| null | template, extended + nullable metrics |
| `EvalAlert` | kind: `regression` \| `dataset_changed`; agent_version: int; previous_version: int; metrics: {metric: `recall`\|`precision`\|`citation_accuracy`, delta: number}[] | new; replaces template `alert: string` |
| `EvalDashboard` (agent) | owner_kind; owner_id; cases_total; range_days; current: EvalRunSummary \| null; delta: {recall, precision, citation_accuracy: number \| null} — latest minus the immediately previous completed full run; every field null when there is no previous run or the two dataset versions differ (FR-066), and a single field null when either value is null; trend: EvalTrendPoint[]; recent_runs: EvalRunSummary[]; alert: EvalAlert \| null | template, with run-level `recent_runs` |
| `EvalOverview` | agents: {agent_id, name, model, enabled, cases_total, latest: EvalRunSummary \| null, sparkline: (number \| null)[] ≤ 10}[]; recent_runs: EvalRunSummary[] ≤ 20 | new |

Template `EvalRun`, `EvalPerTrace`, `EvalRunRecord`, `EvalRunResult` stay unchanged and unused [OPEN Q-9]. Where the eval contracts live inside the shared package is the planner's call [PROPOSAL P-4: one dedicated file, identical in both copies]. A per-case drill-down view of `EvalCaseResult` is not part of this PR [PROPOSAL P-2].

| ID | Direction | Interface | Request | Response | Owner |
|---|---|---|---|---|---|
| IF-1 | client → server | `GET /agents/:id/eval-cases` | — | 200 `EvalCaseListItem[]` (by name) | shared |
| IF-2 | client → server | `POST /agents/:id/eval-cases` | `EvalCaseInput` | 201 `EvalCase`; 404, 409 `duplicate_case_name`, 422 | shared |
| IF-3 | client → server | `PUT /eval-cases/:id` | `EvalCaseInput` | 200 `EvalCase`; 404, 409, 422 | shared |
| IF-4 | client → server | `DELETE /eval-cases/:id` | — | 200 `{ ok: true }`; 404 | shared |
| IF-5 | client → server | `POST /findings/:id/eval-case-draft` | no body (optional body accepted as null) | 200 `EvalCaseDraft`; 404; 409 `finding_not_triaged` \| `agent_missing` | shared |
| IF-6 | client → server | `POST /agents/:id/eval-runs` | `{ case_ids?: string[] }` (omitted / null = all cases, scope `all`; exactly one id = scope `case`) | 202 `EvalRunSummary`; 404; 409 `eval_run_in_progress`; 422 `no_eval_cases`; 429 | shared |
| IF-7 | client → server | `GET /agents/:id/eval-dashboard?days=7\|30\|90` (default 30) | — | 200 `EvalDashboard`; 404 | shared |
| IF-8 | client → server | `GET /eval-runs/:id` | — | 200 `EvalRunDetail`; 404 | shared |
| IF-9 | client → server | `GET /evals/overview` | — | 200 `EvalOverview` | shared |
| IF-10 | client → server | `POST /evals/run-all` | — | 202 `{ started: EvalRunSummary[], skipped: {agent_id, name, reason: 'no_eval_cases' \| 'eval_run_in_progress'}[] }` | shared |
| IF-11 | server → reviewer-core | `reviewPullRequest(input)` (existing) | systemPrompt, model, parsed case diff, llm, strategy, skills, task (PR title), prDescription | `ReviewOutcome`: review.findings (grounded), dropped, costUsd | reviewer-core (unchanged) |
| IF-12 | Claude Code → pre-push gate | `PreToolUse` command hook, JSON on stdin `{tool_name, tool_input.command, cwd}` | — | exit 0 = allow; exit 2 + one-line reason on stderr = deny | claude-harness |
| IF-13 | developer / gate → server | `cd server && pnpm verify:l06` | — | exit 0 = all checks green; non-zero = a check failed | server |

### 9.2 Errors

| Code / status | When | User-visible message | Displayed as | Retry? |
|---|---|---|---|---|
| 422 `validation_error` | request payload has the wrong shape (e.g. missing `name`, `expected_output` not an array, non-integer line numbers); returned by the framework's route-schema validation for every route (`server/src/app.ts:161-171`) | "The case could not be saved: <first field> is invalid" | editor badge | after edit |
| 422 `name_required` | `name` is present but empty or whitespace only (service-level check) | "Name is required" | inline under Name in the editor | after edit |
| 404 `not_found` | agent, case, run or finding not in the workspace | "Not found" | inline in the view | no |
| 409 `duplicate_case_name` | FR-002 | "A case with this name already exists for this agent" | inline under Name in the editor | after rename |
| 409 `finding_not_triaged` | FR-008 | "Accept or dismiss the finding first" | disabled-action hint (the request is not normally sent) | no |
| 409 `agent_missing` | finding's agent deleted | "The agent that produced this finding no longer exists" | inline in the FindingCard action row | no |
| 409 `eval_run_in_progress` | FR-023 | "A run is already in progress" | inline next to the run button | when it ends |
| 422 `invalid_diff` | diff parses to 0 files | "The diff has no changed files" | editor badge | after edit |
| 422 `expectation_file_not_in_diff` | FR-002 | "Expectation N: file is not in the diff" | editor badge | after edit |
| 422 `expectation_outside_diff` | FR-003 | "Expectation N: lines are outside the diff hunks, so it can never be found" | editor badge | after edit |
| 422 `invalid_line_range` | FR-002 | "Expectation N: line range is invalid" | editor badge | after edit |
| 422 `too_many_expectations` / `diff_too_large` / `too_many_cases` / `name_too_long` | §9.3 | "… exceeds the limit of <limit>" | editor badge (too_many_cases: inline on New eval case) | after edit |
| 422 `unsupported_owner_kind` | FR-004 | — (API only) | — | no |
| 422 `no_eval_cases` | FR-024 | "Add a case before running" | inline next to the run button | after adding |
| 429 | rate limit | "Too many runs started — wait a minute" | inline next to the run button | yes |
| Case reason `llm_unavailable` | provider key missing / provider not configured | "No API key for <provider>" | case row and run status | after configuring |
| Case reason `llm_error` / `timeout` / `invalid_output` | FR-028 | "Model call failed" / "Timed out" / "Model output was invalid" | case row status | re-run |
| Run reason `interrupted` | FR-030 | "Interrupted by a server restart" | run status in tables | re-run |

Order of checks: the shape is validated first (`validation_error`); every more specific code in this table (`name_required`, `duplicate_case_name`, `invalid_diff`, `expectation_*`, `invalid_line_range`, limit codes, `unsupported_owner_kind`, `no_eval_cases`) is produced by service-level checks only after the shape is valid. Each error is displayed once, in the place listed; mutations that render their own error do not also raise the global toast (client Insights 2026-12-02). Reason codes are stored; raw provider or driver messages are never stored or returned (server Insights 2026-12-01, 5xx leak).

### 9.3 Limits & constants (single source within this spec)

| Name | Value | Enforced in | Also shown in |
|---|---|---|---|
| Case name length | 1–80 chars | server (FR-002) | editor badge |
| Diff size per case | ≤ 100 000 chars | server | editor badge |
| Expectations per case | 0–20 | server | editor badge |
| PR meta | title ≤ 300, description ≤ 10 000 chars | server | editor |
| Cases per agent | ≤ 50 | server | Evals tab |
| Running runs per agent | 1 | server (FR-023) | run buttons |
| Run start rate | 10 per minute per workspace (IF-6, IF-10) | server | — |
| Trials per case per run | 1 [OPEN Q-6] | server | tooltip "trials" |
| Recent runs, all agents | 20 | server (IF-9) | dashboard |
| Sparkline runs | 10 | server (IF-9) | cards |
| Range options | 7 / 30 / 90 days, default 30 | server (IF-7) | range selector |
| Alert drop threshold | 0.02 (2 points) | server (FR-045) | banner |
| Client poll interval while running | 2 s | client (FR-032) | — |
| Curated seed cases | ≥ 8 | seed (FR-054) | — |
| Pre-push gate internal timeout / settings timeout | 150 s / 180 s | hook (FR-057) | — |
| Deny reason output tail | 20 lines | hook (FR-059) | — |
| verify:l06 budget | ≤ 120 s | measurement (NFR-013) | — |

### 9.4 Consumers & compatibility

- No `mcp/` tool and no `e2e/` flow reads eval endpoints (grep, §4); no change there.
- The client may import only types from `@devdigest/shared`; numeric limits used for client-side validation are mirrored with a sync check (client Insights 2026-12-02).
- Template contracts are tightened, not renamed; old per-case `EvalRunRecord` stays for any external reader.
- The pre-push gate consumes `verify:l06` by fixed name; renaming the script breaks the gate (Risk).

## 10. Workflow & communication

### 10.1 Eval run state

```mermaid
stateDiagram-v2
  [*] --> running: IF-6 start (snapshot frozen, 202)
  running --> completed: all cases finished, ≥1 scored
  running --> failed: all cases error
  running --> failed: server restart (interrupted)
  completed --> [*]
  failed --> [*]
```

Case result per trial: `pending → passed | failed | error`.

### 10.2 Finding → case, and the pre-push gate

```mermaid
flowchart TD
  A[Finding expanded] --> B{accepted or dismissed?}
  B -- no --> B1[Action disabled: Accept or dismiss first]
  B -- yes --> C[IF-5 draft]
  C --> D{diff available?}
  D -- no --> D1[Draft with empty diff + warning]
  D -- yes --> E[Case Editor prefilled]
  D1 --> E
  E --> F{must_not_flag?}
  F -- yes --> F1[Confirm checkbox required]
  F -- no --> G[Save → IF-2]
  F1 --> G
  G --> H{Run on save?}
  H -- yes --> I[IF-6 single-case run]
```

```mermaid
sequenceDiagram
  participant CC as Claude Code
  participant G as pre-push gate
  participant V as server verify:l06
  CC->>G: IF-12 PreToolUse(Bash, command)
  alt command does not invoke git push
    G-->>CC: exit 0 (no check run)
  else git push
    G->>V: IF-13 fixed command, internal timeout 150 s
    alt green
      G-->>CC: exit 0
    else red / cannot start / timeout
      G-->>CC: exit 2 + reason (tail ≤ 20 lines, redacted)
    end
  end
```

Responsibilities: the server owns snapshot, execution, scoring, aggregation and alerts; the client owns presentation, editor validation feedback, polling and diffs between two run details; reviewer-core stays the unchanged review engine; the hook owns only allow/deny around `git push`.

### 10.3 Scoring rules (mechanical, no LLM)

Per case, with grounded findings F and expectations E:
- A must_find expectation is **matched** when ≥ 1 finding in F matches it (§3 Match). One finding may match several expectations; several findings matching one expectation match it once.
- A finding is a **true positive** when it matches ≥ 1 must_find expectation; a **false positive** when it matches ≥ 1 must_not_flag expectation, or the case is a no-findings case. A finding that matches both is a false positive (and its must_find expectation is still matched). Other findings are **unlabelled** and do not enter precision [OPEN Q-2].
- Case **passed** when every must_find is matched, no must_not_flag is hit, and — for a no-findings case — F is empty. Otherwise **failed**; a case whose execution errored is **error**.

Per run (over cases with status passed or failed):
- recall = Σ matched must_find / Σ must_find; `null` when Σ must_find = 0.
- precision = Σ true positives / (Σ true positives + Σ false positives); `null` when the denominator is 0.
- citation accuracy = Σ grounded findings / (Σ grounded + Σ invalid citations); `null` when no finding was produced.
- invalid citations = Σ findings dropped by the grounding gate.
- cases passed / total / errored; trials = cases executed; cost = Σ case costs (the engine's reported cost per review [ASSUMPTION A-3]), `null` if any case cost is unknown; duration = finish − start.
- Delta = latest − the immediately previous completed full run, in points (0.04 → "▲4pt"); null when the two runs' dataset versions differ (FR-066) or either value is null.

### 10.4 Limitations of mechanical scoring (documented by SRC-1 request)

1. **Location, not meaning.** A finding on the right lines with a wrong explanation counts as found; title, severity and category are not compared. An explanation-quality score, if ever added, is a separate metric.
2. **Line drift.** An expectation is bound to new-side line numbers of its diff; a case diff edited later must have its lines updated, and a finding one line outside the range is a miss (no tolerance window) [OPEN Q-13].
3. **Wide findings over-match.** A finding covering lines 1–200 matches every expectation in that range, inflating recall and must_not_flag hits.
4. **Unlabelled findings are invisible to precision.** Real false positives not captured as must_not_flag do not lower precision; only no-findings cases penalise every finding.
5. **Renames and paths.** Paths must match exactly after stripping `a/`, `b/`, `./`; a renamed file is a different file.
6. **Single trial.** LLM output varies between runs; one trial per case makes a 1-case flip noise-sensitive (see [PROPOSAL P-3]).
7. **Context-free runs.** Eval runs skip repo-intel, project context and intent, so production reviews may behave differently (FR-021).
8. **Old-side lines.** Deleted lines cannot be expected (grounding uses new-side hunks only).
9. **Skill body edits.** Recorded via skill versions in the config snapshot, not via the agent version (EC-25).

### Alternatives considered

| Option | Pros | Cons | Chosen? |
|---|---|---|---|
| Precision over all findings (any unexpected finding is FP) | Simple; punishes noise | Penalises correct findings nobody labelled; needs exhaustive labels | no (Q-2 default) |
| Precision over labelled findings only | Matches "must_not_flag lowers precision"; no false penalties | Misses unlabelled FPs (limitation 4) | yes (default) |
| Synchronous run (POST waits for all cases) | No polling | 8+ LLM calls can take minutes; HTTP timeouts | no |
| Async run + polling | Robust; progress | Needs boot reaping | yes |
| LLM judge for matches | Semantic | Cost, nondeterminism; contradicts SRC-1 | no |

## 11. UX & states

| Screen / component | State | What the user sees | Design ref |
|---|---|---|---|
| FindingCard action | enabled / disabled / loading / error | "Turn into eval case" (flask icon); disabled with hint for untriaged; spinner while the draft loads; inline error (`agent_missing`) | SRC-2 |
| Case Editor | loading draft / editing / invalid / saving / save error / draft warning | prefilled fields; badge "valid JSON" / "invalid JSON" / rule message; Save spinner; inline 409/422; `diff_unavailable` notice | SRC-7 |
| Case Editor last-run panel | never run / passed / failed / error / running | "Never run" · "Last run passed · expected 1 finding, got 1 · 1.8s · $0.02" · failed in red · "Model call failed" · "Running…" | SRC-7 |
| Evals tab | loading / empty / with cases / running / error | skeleton rows; empty: "No eval cases yet. Turn a finding into an eval case or create one." with New eval case; rows; "Running k/N"; inline load error with Retry | SRC-6 |
| Eval Dashboard | loading / empty / data / error | skeleton cards; empty: "No eval cases yet — open an agent's Evals tab to add one"; cards + recent runs; inline error with Retry | SRC-3 |
| Agent dashboard | loading / no runs in range / data / alert / running | skeleton; "No runs in the last 30 days"; cards, chart, table; warning or info banner; Run eval disabled with progress | SRC-4 |
| Trend chart | 0 / 1 / many points / mixed datasets | empty text; single dot; lines; broken lines + warning | SRC-4 |
| Compare modal | data / dataset mismatch / same prompt | metric cards, prompt diff, config diffs, case flips; warning; "System prompt unchanged" | SRC-5 |
| Metric values | null | "—" with tooltip "No must-find expectations" / "No labelled findings" / "No findings produced" | §10.3 |

- **State ownership:** the Case Editor modal owns its draft for as long as it is open, across Input tab switches (FR-018); closing discards only after confirmation. Compare selection lives in the page that renders the RECENT RUNS table and resets when the agent or range changes. The selected agent tab stays in `?tab=evals`; the range in `?days=`.
- **Copy:** every string above and in §9.2, in English, in `client/messages/en` (NFR-009).
- **Accessibility:** NFR-008.
- **Deviations from the design:** Expected output JSON items carry `kind` and `end_line` (SRC-7 shows neither); the Evals tab adds run history (SRC-1 requires it, SRC-6 does not show it); invalid-citation counts are added (SRC-1 scenario 4); "Promote", "Learn", "Reply to author", "Stats", "CI" are not built (§2).

## 12. Edge cases

| ID | What happens when … | Expected behaviour | Source | Verified by |
|---|---|---|---|---|
| EC-1 | The finding's file diff cannot be loaded | Draft with empty diff + `diff_unavailable` notice (FR-012) | derived: FR-009 | AC-19 |
| EC-2 | The finding's agent was deleted | 409 `agent_missing` | derived: FR-009 | AC-19 |
| EC-3 | The finding is untriaged | Action disabled; API 409 `finding_not_triaged` | FR-008 | AC-19, AC-20 |
| EC-4 | The same finding is turned into a case twice | Second draft name gets `-2`; both may be saved | derived: FR-009 | AC-19 |
| EC-5 | A case is edited or deleted while a run is in progress | The run uses its snapshot | SRC-1 verify bullet 2 | AC-10 |
| EC-6 | A case is deleted after runs used it | Results keep snapshot name, marked "(deleted)" | FR-006 | AC-28 |
| EC-7 | The agent has no cases | Run buttons disabled with empty state; API 422 `no_eval_cases` | FR-024 | AC-14, AC-26 |
| EC-8 | No must_find expectations in the run | recall `null`, shown "—" | §10.3 | AC-6 |
| EC-9 | No true or false positives | precision `null` | §10.3 | AC-6 |
| EC-10 | The agent produced no finding at all | citation accuracy `null`, invalid citations 0 | §10.3 | AC-6 |
| EC-11 | A finding matches a must_find and a must_not_flag | Expectation matched; finding is a false positive; case failed | §10.3 | AC-8 |
| EC-12 | One finding covers two expectations / two findings hit one | Both matched / matched once, both findings TP | §10.3 | AC-8 |
| EC-13 | Paths differ by `a/`, `b/`, `./` or by letter case | Prefixes ignored; case differences do not match | §3 Match | AC-9 |
| EC-14 | The provider key is missing | Every case `error` `llm_unavailable`; run `failed` | FR-028, FR-029 | AC-31 |
| EC-15 | The server restarts mid-run | Run `failed` `interrupted` at boot | FR-030 | AC-30 |
| EC-16 | Run is started twice quickly | Second gets 409; buttons disabled while running | FR-023 | AC-14, AC-27 |
| EC-17 | "Run all agents" while some agents have no cases or are running | Those agents skipped with reasons | FR-043 | AC-34 |
| EC-18 | Comparing runs with different dataset versions | Warning shown | FR-049 | AC-38 |
| EC-19 | Comparing runs with the same prompt | "System prompt unchanged" + other config diffs | FR-048 | AC-38 |
| EC-20 | Trend range has 0 or 1 run | Empty text / single point | FR-051 | AC-39 |
| EC-21 | Expected output is not valid JSON or not the expectation shape | Badge "invalid JSON" or the rule; Save disabled | FR-015 | AC-22 |
| EC-22 | Diff, expectation count, name or case count over limit | 422 with the limit code | §9.3 | AC-15 |
| EC-23 | A must_not_flag expectation lies outside the hunks | Accepted (harmless) | FR-003 (must_find only) | AC-15 |
| EC-24 | Diff or PR meta contains HTML / script text | Rendered as text | NFR-002 | AC-42 |
| EC-25 | A linked skill's body changed without an agent version bump | Run config snapshots differ in skill versions; compare lists it | FR-031, FR-048 | AC-47 |
| EC-26 | A case's cost is unknown | Run cost `null`, shown "—" | §10.3 | AC-46 |
| EC-27 | Push hidden in a compound command (`cd server && git push`, `git -C . push origin x`) | Gated like a plain `git push` | FR-057 | V-7, V-8 |
| EC-28 | The gate cannot run the check (missing dependencies) or it times out | Deny with "could not run verify:l06" / "verify:l06 timed out" | FR-057 | V-8 |
| EC-29 | An agent with cases and runs is deleted | Its cases and runs are deleted; dashboard drops its card | FR-065 | AC-41 |
| EC-30 | Model output invalid after engine retries | Case `error` `invalid_output` | FR-028 | AC-31 |

## 13. Acceptance criteria & verification

### 13.1 Acceptance criteria (method: test)

| ID | Given / When / Then (concrete values) | Proves | Level |
|---|---|---|---|
| AC-1 | Given a must_find `src/config.ts` 12–12 and a grounded finding `src/config.ts` 10–14, When the case is scored, Then the expectation is matched, recall = 1.0 and the case passes | FR-025, FR-027, US-1 | server unit |
| AC-2 | Given a must_find `src/config.ts` 12–12, When the only finding is `src/config.ts` 20–22 (or `src/other.ts` 12–12), Then recall = 0 and the case fails | FR-025, US-1 | server unit |
| AC-3 | Given case A (must_find `a.ts` 5–5, finding `a.ts` 5–5) and case B (must_not_flag `b.ts` 3–4, finding `b.ts` 4–4), When the run is scored, Then precision = 0.5 and case B fails; without B's finding precision = 1.0 and B passes | FR-025, FR-027, FR-056, US-1 | server unit |
| AC-4 | Given a no-findings case, When the agent returns 1 grounded finding, Then the case fails and the finding counts as a false positive; When it returns 0, Then the case passes | FR-025, US-1 | server unit |
| AC-5 | Given a stub LLM that counts calls and an 8-case snapshot, When the run executes and scores, Then the stub saw exactly 8 review calls (single-pass) and scoring alone, called on stored outputs, makes 0 calls | FR-025, FR-056, NFR-004, US-1 | server unit |
| AC-6 | Given a run whose cases have no must_find, no labelled findings and no findings at all, When scored, Then recall, precision and citation accuracy are `null`, invalid citations = 0 | FR-027, EC-8, EC-9, EC-10, US-1 | server unit |
| AC-7 | Given a case where the engine produced 4 findings and dropped 1 by grounding, When scored, Then citation accuracy = 0.75 and invalid citations = 1 | FR-027, US-1 | server unit |
| AC-8 | Given finding `a.ts` 5–10 and must_find `a.ts` 5–5 and 9–9, Then both are matched; Given two findings on must_find `a.ts` 5–5, Then it is matched once and both are TP; Given a finding hitting must_find and must_not_flag on `a.ts` 5–5, Then it is FP and the case fails | FR-025, EC-11, EC-12, US-1 | server unit |
| AC-9 | Given must_find `src/a.ts` 3–3, When the finding cites `./src/a.ts` or `b/src/a.ts`, Then it matches; When it cites `src/A.ts`, Then it does not | FR-025, EC-13, US-1 | server unit |
| AC-10 | Given an agent with cases c1 (must_find `x.ts` 2–2) and c2, and a run started with a stub LLM that waits until released, When c1's expectation is changed to `x.ts` 9–9 and c2 is deleted after start and the stub is released, Then the run's results score c1 against 2–2, include c2 under its snapshot name, and the run's dataset version equals the one returned at start | FR-019, FR-022, FR-006, FR-056, EC-5, US-1 | server unit |
| AC-11 | Given two snapshots with identical case content in different order, Then their dataset versions are equal and match `^ds-[0-9a-f]{8}$`; When one diff line changes, Then the versions differ | FR-020, US-1 | server unit |
| AC-12 | Given the server and client vendored shared copies, When the eval contract definitions (§9.1 types) are compared — by whole file if they live in a dedicated file, otherwise by definition — Then they are textually identical | FR-056, NFR-011, US-7 | server unit |
| AC-13 | Given the seeded Security Reviewer (version 3, model `m1`) with 8 cases and a mock LLM, When `POST /agents/:id/eval-runs` with no body, Then 202 with `status: running`, `scope: all`, `cases_total: 8`; and polling `GET /eval-runs/:id` reaches `completed` with `agent_version: 3`, `model: m1`, a `dataset_version`, `cases_done: 8`, metrics, and a config snapshot containing the system prompt | FR-019, FR-021, FR-026, FR-027, FR-031, FR-032, US-1 | server integration |
| AC-14 | Given a running run for agent A, When another run of A is requested, Then 409 `eval_run_in_progress`; Given agent B with 0 cases, Then 422 `no_eval_cases`; Given a `case_ids` entry of another agent, Then 404 | FR-023, FR-024, EC-7, EC-16, US-1 | server integration |
| AC-15 | Given agent A with case "stripe-key-leak", When creating "Stripe-Key-Leak" → 409 `duplicate_case_name`; diff "hello" → 422 `invalid_diff`; expectation file `nope.ts` → 422 `expectation_file_not_in_diff`; must_find on a line outside the hunks → 422 `expectation_outside_diff`; must_not_flag outside the hunks → 201; `owner_kind: skill` → 422 `unsupported_owner_kind`; end_line < start_line → 422 `invalid_line_range`; a 100 001-char diff → 422 `diff_too_large`; 21 expectations → 422 `too_many_expectations`; a 51st case → 422 `too_many_cases`; name `"   "` → 422 `name_required`; a payload without `name`, with `expected_output: "x"` or with `start_line: 1.5` → 422 `validation_error` | FR-001, FR-002, FR-003, FR-004, EC-22, EC-23, NFR-006, US-5 | server integration |
| AC-16 | Given case c1 passed in the latest full run with 1 grounded finding and case c2 never run, When `GET /agents/:id/eval-cases`, Then c1 has `status: passed, got: 1` and c2 `status: never_run, got: null` | FR-005, US-1 | server integration |
| AC-17 | Given workspaces W1 and W2, When W2 calls IF-1..IF-8 with W1's agent, case, finding or run ids, Then every call returns 404 and W1's data is unchanged | NFR-001, US-1 | server integration |
| AC-18 | Given an accepted finding `src/config.ts` 12–12, CRITICAL, security, "Hardcoded Stripe secret key", by Security Reviewer, on a PR whose stored patch covers `src/config.ts`, When `POST /findings/:id/eval-case-draft`, Then 200 with `owner_id` = Security Reviewer, `name: hardcoded-stripe-secret-key`, one expectation `{kind: must_find, file: src/config.ts, start_line: 12, end_line: 12, severity: CRITICAL, category: security}`, `input_diff` containing `+++ b/src/config.ts`, and the agent's case count unchanged | FR-009, FR-010, US-2 | server integration |
| AC-19 | Given a dismissed finding, Then the draft expectation is `must_not_flag`; an untriaged finding → 409 `finding_not_triaged`; a finding whose agent was deleted → 409 `agent_missing`; a finding whose file has no patch and no clone → 200 with `input_diff: ""` and `warnings: ["diff_unavailable"]`; a second draft from the same finding after the first was saved → name `hardcoded-stripe-secret-key-2` | FR-008, FR-009, FR-012, EC-1, EC-2, EC-3, EC-4, US-2 | server integration |
| AC-20 | Given an expanded FindingCard, When the finding is accepted, Then "Turn into eval case" is enabled and clicking it calls the draft request once; When the finding is untriaged, Then it is disabled and shows "Accept or dismiss the finding first" | FR-007, FR-008, EC-3, US-2 | client unit |
| AC-21 | Given the Case Editor opened from a must_not_flag draft, Then Save is disabled; When the user ticks "Confirm: this location must not be flagged" and presses Save, Then one create request is sent with the draft's fields and nothing was sent before | FR-010, FR-011, US-2 | client unit |
| AC-22 | Given the Case Editor, When Expected output is `[{` Then the badge reads "invalid JSON" and Save is disabled; When it is `[{"kind":"must_find","start_line":3}]` Then the badge reads "Expectation 1: file is required"; When "+ Finding skeleton" is pressed Then one skeleton object is appended; Given a diff adding 1 line to `src/config.ts`, Then the Files tab lists "src/config.ts +1 −0"; Given "New eval case", Then the editor opens empty with one must_find skeleton | FR-013, FR-014, FR-015, EC-21, US-5 | client unit |
| AC-23 | Given a saved case with "Run on save" on, When Save succeeds, Then one run request with `case_ids: [id]` is sent; When the draft has unsaved changes, Then "Run case" is disabled | FR-016, FR-017, US-5 | client unit |
| AC-24 | Given edits in the Diff tab, When the user switches to PR meta and back, Then the edits remain; When Cancel is pressed, Then "Discard unsaved changes?" appears and the modal stays open until confirmed | FR-018, US-5 | client unit |
| AC-25 | Given a full run r1 and then a single-case run r2 of case c1, When `GET /agents/:id/eval-dashboard`, Then `recent_runs` and `trend` contain r1 only, and `GET /agents/:id/eval-cases` shows c1's status from r2 | FR-033, US-5 | server integration |
| AC-26 | Given 5 cases (passed, passed, failed, no-findings passed, never run) and a latest full run with recall 0.82 (prev 0.78), precision 0.91 (prev 0.93), citation 0.95 (prev 0.94) with 1 invalid citation, 3/5 passed, When the Evals tab renders, Then it shows "3 / 5 passing", cards "82% ▲4pt", "91% ▼2pt", "95% ▲1pt" with "1 invalid citation", rows "expected 1 finding, got 1", "never run", chip "empty []" and "CRITICAL · security", a history table, and "View full dashboard →"; given the same data with `delta` all null (dataset changed), Then the cards show "82%", "91%", "95%" with no ▲/▼ delta; with 0 cases it shows the empty state and Run all evals disabled | FR-034, FR-035, FR-036, FR-038, FR-050, FR-066, EC-7, US-1 | client unit |
| AC-27 | Given the Evals tab, When "Run all evals" is pressed and the run summary reports `running, cases_done: 3, cases_total: 8`, Then the button is disabled and reads "Running 3/8"; When the summary becomes `completed`, Then the case list and metrics are refetched | FR-032, FR-037, EC-16, US-1 | client unit |
| AC-28 | Given case c1 used by run r1, When c1 is deleted, Then `GET /eval-runs/r1` still lists c1's result with its snapshot name and `case_deleted: true`, and c1's expectations as at r1's start | FR-006, EC-6, NFR-012, US-5 | server integration |
| AC-29 | Given a case row, When Delete is pressed, Then a confirmation appears; When confirmed, Then one delete request is sent and the row disappears | FR-039, US-5 | client unit |
| AC-30 | Given an eval run stored as `running`, When the app boots, Then the run is `failed` with error `interrupted` | FR-030, EC-15, NFR-007, US-1 | server integration |
| AC-31 | Given 3 cases and a stub LLM that throws for case 2, When the run executes, Then case 2 is `error` `llm_error`, `cases_errored: 1`, metrics use cases 1 and 3, run `completed` and the process is still serving; Given a stub throwing for every case (or no provider key), Then the run is `failed` (`llm_error` / `llm_unavailable`); Given invalid output after retries, Then `invalid_output` | FR-026, FR-028, FR-029, EC-14, EC-30, NFR-007, US-1 | server unit |
| AC-32 | Given overview data with 2 agents (Security Reviewer, `gpt-4.1`, latest v7 2026-05-29 09:14, 17/20, recall 0.82) and 25 full runs, When `/eval` renders, Then the sidebar shows "Eval Dashboard" active, the card reads "Last run v7 · 2026-05-29 09:14 · 17/20 pass" with "82%", and the recent-runs table has 20 rows | FR-040, FR-041, FR-042, NFR-006, US-4 | client unit |
| AC-33 | Given no agent with cases or runs, When `/eval` renders, Then it shows "No eval cases yet — open an agent's Evals tab to add one" | FR-041, US-4 | client unit |
| AC-34 | Given agents A (2 cases), B (0 cases), C (running run), When `POST /evals/run-all`, Then 202 with `started` = [A's run] and `skipped` = [{B, no_eval_cases}, {C, eval_run_in_progress}] | FR-043, EC-17, US-4 | server integration |
| AC-35 | Given full runs v6 (precision 0.93, ds-aaaa0001) and v7 (precision 0.91, recall up, same dataset) within 30 days and one run 40 days old, When `GET /agents/:id/eval-dashboard?days=30`, Then the old run is absent, `trend` is chronological, and `alert = {kind: regression, agent_version: 7, previous_version: 6, metrics: [{precision, −0.02}, …]}` and `delta.precision = −0.02`; Given v7 on ds-bbbb0002, Then `alert.kind = dataset_changed` and `delta` = {recall: null, precision: null, citation_accuracy: null}; Given runs v5 (ds-a, precision 0.95), v6 (ds-b), v7 (ds-a, precision 0.91), Then v7 is compared with v6 only: `alert.kind = dataset_changed`, no regression alert against v5 | FR-045, FR-046, FR-066, US-4 | server integration |
| AC-36 | Given that dashboard data, When `/eval/<agentId>` renders, Then the banner reads "Precision dipped 2 pts on v7 — recall and citation both up", the range selector shows "30 days", "Run eval" is present, and with no runs in range it reads "No runs in the last 30 days" | FR-044, FR-045, US-4 | client unit |
| AC-37 | Given 5 runs in RECENT RUNS, When two checkboxes are checked, Then "Compare" is enabled and the other three are disabled; each checkbox has the accessible name "Select run v7, 2026-05-29 09:14" (etc.) | FR-047, FR-038, NFR-008, US-3 | client unit |
| AC-38 | Given run v6 (0.78 / 0.93 / 0.94, 2 invalid citations, $0.21, prompt without "Flag unused imports as suggestions.") and v7 (0.82 / 0.91 / 0.95, 1 invalid citation, $0.23, prompt with it), When Compare opens, Then the title is "Compare runs · v6 → v7", cards show "78% → 82% ▲4pt", "93% → 91% ▼2pt", "94% → 95% ▲1pt", "0.21 → 0.23 ▲0.02", "2 → 1" invalid citations, the prompt diff marks that line as added, and case flips are listed; with identical prompts it shows "System prompt unchanged"; with different dataset versions it shows the FR-049 warning; prompt text `<b>x</b>` renders as text | FR-048, FR-049, FR-050, EC-18, EC-19, US-3 | client unit |
| AC-39 | Given 3 trend points (v5 ds-a, v6 ds-a, v7 ds-b), When the chart renders, Then 3 points per series are drawn with a line break between v6 and v7 and the text "These runs used 2 different case sets — compare points only within one set"; When point v7 is focused, Then the tooltip shows "v7 · gpt-4.1 · ds-b… · $0.23 · 20 trials" and the three values; with 0 points it shows the empty text and with 1 point a single dot | FR-051, FR-052, FR-053, EC-20, US-6 | client unit |
| AC-40 | Given an empty database, When the seed runs twice, Then the Security Reviewer has the same N ≥ 8 cases (≥ 5 with a must_find, ≥ 2 with a must_not_flag, ≥ 1 with no expectations), no duplicate names, and every case passes FR-002/FR-003 validation | FR-054, US-1 | server integration |
| AC-41 | Given agents A and B with cases and runs, When A is deleted, Then A's cases and runs return 404 and B's are unchanged | FR-065, EC-29, NFR-012, US-1 | server integration |
| AC-42 | Given a case diff line `+<img src=x onerror=alert(1)>` and PR title `<script>x</script>`, When the Case Editor (Diff and PR meta tabs) renders, Then the text is visible verbatim and no `img` or `script` element exists | NFR-002, EC-24, US-5 | client unit |
| AC-43 | Given the pre-push gate script and JSON inputs for Bash `git status`, Bash `pnpm test`, and a `Read` tool call, When each is piped to it, Then it exits 0 within 1 s and starts no check | FR-058, NFR-014, US-7 | server unit (runs the hook as a process) |
| AC-44 | Given a case diff containing the marker `EVAL_LOG_MARKER_42` and a system prompt containing `PROMPT_MARKER_42`, When a run executes with captured logs, Then neither marker appears in any log line, and "run started", "case finished" and "run finished" records are present | NFR-003, NFR-010, US-1 | server unit |
| AC-45 | Given a stub LLM that returns the finding `src/config.ts` 12–12 only when the system prompt contains "hardcoded secrets", and one must_find case at that location, When a run executes with prompt "Look for hardcoded secrets." and then, after changing the agent's prompt to "Only comment on naming.", a second run executes, Then run 1 recall = 1.0, run 2 recall = 0.0, and their config snapshots carry the two prompts | FR-021, FR-031, US-3 | server integration |
| AC-46 | Given a run whose case 1 cost is $0.01 and case 2 cost is unknown, When it completes, Then `cost_usd` is `null` and the UI shows "—" | FR-027, EC-26, US-1 | server unit + client unit |
| AC-47 | Given agent version 4 with linked skill `secret-leakage-gate` v1, a full run, then the skill body edited to v2 without an agent version change and a second run, When both details are fetched and compared, Then the snapshots list v1 and v2 and the compare modal shows "Skills: secret-leakage-gate v1 → v2" | FR-031, FR-048, EC-25, US-3 | server integration + client unit |

### 13.2 Other verification (measurement · inspection · demonstration)

Model-dependent demonstrations and measurements — V-3, V-5, V-6, V-7, V-9, V-14 — are run by the user at agreed stop points, not by the implementation agents (D-8). For V-9 the `removed` series runs before the two unit-testing rules are restored and the `restored` series after.

| ID | Verifies | Method | Conditions / data | Observable outcome (pass when …) |
|---|---|---|---|---|
| V-1 | NFR-005 | Measurement | local stack, one agent with 50 cases and 200 completed runs of 50 results, 20 requests per endpoint | p95 ≤ 300 ms for IF-1, IF-7, IF-8, IF-9 |
| V-2 | NFR-013, FR-055 | Measurement | dev laptop, network off, no API keys in env; once with Docker stopped and once with Docker running | `cd server && pnpm verify:l06` exits 0 in ≤ 120 s both times; with Docker stopped the integration test reports skipped, with Docker running exactly one small integration test (migrations apply + eval routes respond) runs and passes |
| V-3 | SC-001 (sensitivity), FR-021 | Demonstration | seeded Security Reviewer, ≥ 8 cases, a real model; three full runs: baseline prompt → changed prompt (one instruction removed) → deliberately bad prompt (e.g. "Report only style nits") | the three runs' metrics are recorded in the PR; the bad prompt lowers recall or precision by ≥ 0.10 vs baseline, and the changed prompt moves ≥ 1 metric |
| V-4 | US-1 independent test | Demonstration | seeded stack, stubbed or real LLM | Evals tab → Run all evals → cards and rows fill; run shows model, vN, ds-…, cost |
| V-5 | SC-002, SC-003, US-2..US-4 | Demonstration (video) | real stack | video: finding → case → run → metrics → prompt change → second run → comparison |
| V-6 | US-3 | Demonstration | two real full runs | screenshot of the compare modal attached to the PR |
| V-7 | FR-057, SC-004, EC-27 | Demonstration | Claude Code sessions on this branch with the gate registered; at least one push attempted while `verify:l06` is red | the PR documents one real caught case: the command the agent tried, the deny reason it received, what was fixed, and the later green push |
| V-8 | FR-057, FR-059, FR-060, FR-061, EC-27, EC-28, NFR-014 | Inspection + demonstration | the hook script and settings | the command run is a constant; no `tool_input` text reaches a shell; no env dump; output tail ≤ 20 lines with token-like strings redacted; registration sits in `PreToolUse` / `Bash` next to the existing gates; with dependencies removed or a sleep-forever check the push is denied with the matching reason; with the override variable set the push is allowed and logged |
| V-9 | FR-062, FR-063, FR-064, FR-067, FR-068, SC-005 | Demonstration (by the user) | `evals/`, a model; `eval:repeat skills/unit-testing -n 3 --label removed` on the current SKILL.md, then restore the two rules, then `-n 3 --label restored`, `eval:delta removed restored` | `-n 3` is not capped to 2; the delta shows the practices for the two rules lower under `removed` and at ≥ the case threshold (0.8 for new cases, 1.0 for the existing two) under `restored`; case count 3–4; substring-checkable practices use grounding; the PR includes the delta table |
| V-10 | FR-055, FR-069, NFR-011, §10.4 | Inspection | the PR | the PR description lists what `verify:l06` checks; no applied migration file changed; §10.4 limitations present; the server-unit workflow's path filter includes the three paths of FR-069 |
| V-11 | NFR-008 | Inspection + demonstration | keyboard only | every new control reachable by Tab, operable with Enter/Space, modals close on Esc with focus returned |
| V-12 | NFR-009 | Inspection | new client code | no inline user-facing strings; formats via locale helpers |
| V-13 | NFR-010 | Inspection | one run in the dev log | one started, one per-case, one finished/failed record with the listed fields |
| V-14 | NFR-004 | Measurement | one seeded 8-case full run on the default model | the run's cost is recorded in the PR next to the case count |
| V-15 | NFR-014 | Measurement | 5 non-push Bash calls in a session | each passes the gate in < 1 s |

## 14. Success criteria

| ID | Measurable outcome (tech-agnostic) | Goal | How measured |
|---|---|---|---|
| SC-001 | After changing an agent's prompt and re-running, the user sees the direction of each metric vs the previous run within 2 clicks from the agent's Evals tab, and a deliberately bad prompt visibly worsens at least one metric | G-1 | V-3, V-5 |
| SC-002 | A triaged finding becomes a saved eval case with at most 3 clicks plus review | G-2 | V-5 |
| SC-003 | 100 % of stored runs show model, agent version, dataset version and cost (or "—" when unknown) | G-3 | AC-13, V-5 |
| SC-004 | During the documented sessions, 0 pushes by Claude Code went through while `verify:l06` was red | G-4 | V-7 |
| SC-005 | Removing the two unit-testing rules lowers the pass rate of their practices across ≥ 3 trials, and restoring them brings it back to the threshold | G-5 | V-9 |

## 15. Assumptions

| ID | Assumption | Where used | Confirmed? |
|---|---|---|---|
| A-1 | Agent version + effective skill versions are enough to identify "the configuration" of a run; `output_schema`, `ci_fail_on` and `repo_intel` do not affect eval output (repo-intel is off in eval runs) | §3, FR-019, `EvalConfigSnapshot` | no |
| A-2 | Claude Code treats a hook that exceeds its settings timeout as non-blocking (the tool call proceeds), so the gate must enforce its own shorter timeout and deny | FR-057, §9.3 | no |
| A-3 | Eval runs use the same provider keys and pricing as reviews; the engine's `costUsd` is the run cost source | FR-026, §10.3 | no |
| A-4 | The seed's case diffs use clearly fake secret-like strings that GitHub push protection does not flag | FR-054, Risks | no |

## 15a. Proposals

| ID | Proposal | Why | Cost | Status |
|---|---|---|---|---|
| P-1 | "Promote vN": restore an older run's config as a new agent version from the compare modal | In the design (SRC-5); closes the loop after a regression | M | open (not in this PR) |
| P-2 | Run detail drill-down: per-case findings with match labels and the dropped citations | Explains a failed case without re-running | M | open |
| P-3 | N trials per case (1–5) with mean and spread per metric | LLM nondeterminism makes 1-trial deltas noisy (limitation 6) | M | open |
| P-4 | Keep the eval contracts in one dedicated shared file, identical in both copies | Makes the identity check (AC-12) a whole-file comparison and avoids the known drift in `eval-ci.ts` / `knowledge.ts` | S | not accepted as a spec requirement; the planner chose it as an implementation detail (D-11) |
| P-5 | Skill-level product evals (SRC-8) reusing the same case/run model with `owner_kind: skill` | Design exists; contract already has `skill` | L | open (D-2: out of scope) |

## 16. Decisions

| ID | Question / proposal | Decision | Consequence | By | Date |
|---|---|---|---|---|---|
| D-1 | Where does the spec go? | `specs/eval-pipeline.md` at the repo root (homework checklist path), overriding the `docs/specs/YYYY-MM-DD-…` rule for this spec only | File name has no date prefix; all other spec rules apply | user | 2026-12-20 |
| D-2 | Which extras are in scope? | Core + Case Editor, Trends, pre-push hard gate, own skill eval; the skill editor Evals tab (SRC-8) is reference only | US-5..US-8 included; FR-004 rejects `owner_kind: skill`; P-5 | user | 2026-12-20 |
| D-3 | Branch / PR | Everything lands on the current branch in one PR | One rollout (§4a); the PR carries screenshot, video and caught-case notes | user | 2026-12-20 |
| D-4 | Reference solutions | Use only the template (this repo) and the given designs; no finished solution of this homework | All facts in §4 come from this repo | user | 2026-12-20 |
| D-5 | SF-1 / planner Q-1: FR-045 and FR-066 disagreed on which previous run the alert compares with | Always compare the latest completed full run with the immediately previous completed full run. If the dataset versions differ: `dataset_changed` alert and every `EvalDashboard.delta` field null (cards hide deltas). If equal: regression check, any drop ≥ 0.02 → `regression` alert | FR-035, FR-045, FR-066, §9.1, §10.3, AC-26, AC-35 aligned | user | 2026-12-20 |
| D-6 | SF-2: errors for payloads with the wrong shape | 422 `validation_error` from the framework (`app.ts:161-171`); empty or whitespace name → 422 `name_required` from the service; the specific §9.2 codes come from service checks after the shape is valid | Two §9.2 rows and an order-of-checks note | user | 2026-12-20 |
| D-7 | SF-3: is `server/package.json` skip-worktree? | It may be on some clones (`TESTING.md:91`); in this checkout it is tracked normally (`git ls-files -v` → `H`); the hand-over confirms `verify:l06` is staged | §4 and Risks reworded | user | 2026-12-20 |
| D-8 | Planner Q-3 / SF-4: who runs model calls; verify:l06 budget | The user runs V-3, V-5, V-6, V-7, V-9, V-14 at stop points; V-9 `removed` before the restore, `restored` after; the `eval:repeat` trial cap may rise to 5. The 120 s `verify:l06` budget applies with Docker stopped and running (one small integration test) | FR-064, FR-067, NFR-013, V-2, V-9, §13.2 note | user | 2026-12-20 |
| D-9 | Planner Q-4: threshold for new unit-testing cases | 0.8 for new cases; existing cases keep 1.0 (the skills CI job is blocking) | FR-068 | user | 2026-12-20 |
| D-10 | Planner Q-5: server-unit CI path filter | Also `client/src/vendor/shared/**`, the gate script and `specs/eval-pipeline.md` | FR-069 | user | 2026-12-20 |
| D-11 | Planner Q-2: where the eval contracts live | A dedicated file identical in both shared copies, as an implementation choice only; P-4 stays not accepted as a spec requirement | AC-12 allows a whole-file comparison | user | 2026-12-20 |

## 17. Open questions

| ID | Question | Blocking? | Default applied | Options + recommendation |
|---|---|---|---|---|
| Q-1 | Can an untriaged finding become a case? | no | No: action disabled, API 409 | (a) no (rec.: SRC-1 maps only accepted/dismissed); (b) yes, as must_find draft |
| Q-2 | Which findings enter precision? | no | Only labelled ones (match a must_find or must_not_flag, or any finding in a no-findings case) | (a) labelled only (rec.); (b) all findings, unexpected = FP |
| Q-3 | Where does the pure scoring rule live? | no | server, as a pure function with no I/O | (a) server (rec.: no reviewer-core API change); (b) reviewer-core (shareable with CI) |
| Q-4 | How are single-case runs treated? | no | Stored as scope `case`; update case status; excluded from history, trends, deltas, alerts | (a) as default (rec.); (b) not stored; (c) normal runs |
| Q-5 | Dataset version format | no | `ds-` + 8 hex of a content hash, order-independent | (a) content hash (rec.: stateless, equal sets compare equal); (b) per-agent counter bumped on each case change |
| Q-6 | Trials per case per run | no | 1 | (a) 1 (rec., cost); (b) configurable 1–5 (P-3) |
| Q-7 | Person-only override for the pre-push gate? | no | Yes, `PRE_PUSH_GATE_ACCEPT_RISK`, logged | (a) yes, like `pr-self-review-gate.py` (rec.); (b) no override |
| Q-8 | Does `verify:l06` also run `tsc --noEmit`? | no | No (vitest checks + spec presence only) | (a) no (rec., speed); (b) yes |
| Q-9 | What happens to unused template contracts `EvalRun`, `EvalPerTrace`, `EvalRunRecord`, `EvalRunResult`? | no | Kept unchanged | (a) keep (rec., no consumer breaks); (b) remove |
| Q-10 | Draft diff scope from a finding | no | Only the finding's file | (a) one file (rec., smaller, cheaper runs); (b) whole PR diff |
| Q-11 | Alert threshold | no | 0.02 drop on any metric vs the immediately previous completed full run, same dataset only (comparison rule fixed by D-5) | (a) 0.02 (rec., matches SRC-4 "2pts"); (b) configurable |
| Q-12 | What does the Files tab do? | no | Read-only list of files in the diff with +/− counts; `input_files` unused | (a) read-only (rec.: the engine has no slot for extra files); (b) editable extra files as context |
| Q-13 | Line-overlap tolerance | no | None (exact overlap) | (a) none (rec., matches SRC-1 rule); (b) ±N lines |

## 18. Risks

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| `server/package.json` may be `skip-worktree` on some clones (`TESTING.md:91`); in this checkout it is tracked normally (`git ls-files -v` → `H`) | low / high (the gate and the homework check depend on `verify:l06`) | The hand-over confirms `verify:l06` is staged (D-7) |
| The template `eval_runs.case_id` cascade would erase history on case delete | high / high | Run history must not depend on the case row (FR-006); planner decides the data model in a new migration |
| `eval_cases.owner_id` has no FK, so agent deletion leaves orphans | medium / medium | FR-065 |
| Background run failure becomes an unhandled rejection and crashes the API (server Insights 2026-12-01) | medium / high | FR-028..FR-030 treat failure as state; AC-31 checks the process stays up |
| Agent version bump races / snapshot not transaction-aware (server Insights 2026-12-01, 2026-12-02) | low / medium | Read agent config and version once at run start into the snapshot |
| Hook timeout lets the push through (A-2) | medium / high | Internal timeout shorter than the settings timeout, deny on expiry |
| Gate denies pushes whose command merely mentions `git push` in text | low / low | Accept conservative matching; documented in V-8 |
| Seed diffs with secret-like strings blocked by GitHub push protection (A-4) | medium / medium | Use obviously fake, non-matching patterns |
| LLM nondeterminism makes the sensitivity test flaky | medium / medium | Use a clearly bad prompt; record numbers; P-3 |
| Client runtime value import from `@devdigest/shared` breaks every page (client Insights 2026-12-02) | medium / high | Type-only imports; mirrored limits with a sync check |
| Unit tests that build the app warn without a DB (server Insights 2026-12-08) | medium / low | verify:l06 tests never count warn lines |
| Eval runs cost money on each click | medium / medium | Rate limit, 1 running run per agent, 50-case cap; cost shown per run |

## 19. Deviations — as implemented

| Spec item | Implemented as | Why | Accepted by |
|---|---|---|---|

## 20. Revision log

| Rev | Date | Status | Change |
|---|---|---|---|
| 1 | 2026-12-20 | in-review → approved | First version from SRC-1..SRC-11 |
| 2 | 2026-12-20 | in-review | Planner spec feedback SF-1..SF-4 and planner Q-2..Q-5 (D-5..D-11): one alert comparison rule with nullable deltas; `validation_error` / `name_required` rows; skip-worktree wording; verify:l06 budget with Docker; user-run model demos; FR-067 (trial cap 5), FR-068 (threshold 0.8), FR-069 (CI path filter); AC-12, AC-26, AC-35, V-2, V-9, V-10 updated |

## 21. Traceability matrix

| Requirement | Source | Goal | Story | Interfaces | Verified by | Method |
|---|---|---|---|---|---|---|
| FR-001 | SRC-1 intro; SRC-9 | G-2 | US-5 | IF-2 | AC-15, AC-16 | test (server integration) |
| FR-002 | derived: FR-001; SRC-7; D-6 | G-2 | US-5 | IF-2, IF-3 | AC-15 | test (server integration) |
| FR-003 | derived: FR-025 | G-2 | US-5 | IF-2, IF-3 | AC-15 | test (server integration) |
| FR-004 | D-2 | G-2 | US-5 | IF-2 | AC-15 | test (server integration) |
| FR-005 | SRC-6 | G-1 | US-1 | IF-1 | AC-16 | test (server integration) |
| FR-006 | SRC-1 bullet 3 | G-3 | US-5 | IF-3, IF-4, IF-8 | AC-10, AC-28 | test (server unit, integration) |
| FR-007 | SRC-2; SRC-1 bullet 2 | G-2 | US-2 | IF-5 | AC-20 | test (client unit) |
| FR-008 | SRC-1 bullet 2 | G-2 | US-2 | IF-5 | AC-19, AC-20 | test (server integration, client unit) |
| FR-009 | SRC-1 bullet 2 | G-2 | US-2 | IF-5 | AC-18, AC-19 | test (server integration) |
| FR-010 | SRC-1 AC | G-2 | US-2 | IF-5, IF-2 | AC-18, AC-21 | test |
| FR-011 | SRC-1 bullet 2 | G-2 | US-2 | IF-2 | AC-21 | test (client unit) |
| FR-012 | derived: FR-009 | G-2 | US-2 | IF-5 | AC-19 | test (server integration) |
| FR-013 | SRC-7 | G-2 | US-5 | IF-2, IF-3 | AC-22 | test (client unit) |
| FR-014 | SRC-6; SRC-1 extra | G-2 | US-5 | IF-2 | AC-22 | test (client unit) |
| FR-015 | SRC-7; derived: FR-002 | G-2 | US-5 | — | AC-22 | test (client unit) |
| FR-016 | SRC-7 | G-2 | US-5 | IF-6 | AC-23 | test (client unit) |
| FR-017 | SRC-7 | G-2 | US-5 | IF-6 | AC-23 | test (client unit) |
| FR-018 | client Insights 2026-12-02 | G-2 | US-5 | — | AC-24 | test (client unit) |
| FR-019 | SRC-1 bullet 3 | G-1, G-3 | US-1 | IF-6 | AC-10, AC-13 | test |
| FR-020 | SRC-1 scenario 6 | G-3 | US-1 | IF-6, IF-8 | AC-11 | test (server unit) |
| FR-021 | SRC-1 scenario 3 | G-1 | US-1 | IF-11 | AC-13, AC-45 | test (server integration) |
| FR-022 | SRC-1 verify | G-1 | US-1 | IF-6 | AC-10 | test (server unit) |
| FR-023 | derived: FR-019 | G-1 | US-1 | IF-6 | AC-14 | test (server integration) |
| FR-024 | derived: FR-019 | G-1 | US-1 | IF-6 | AC-14 | test (server integration) |
| FR-025 | SRC-1 bullet 4, AC | G-1 | US-1 | — | AC-1..AC-9 | test (server unit) |
| FR-026 | SRC-1 scenario 4; SRC-7 | G-1 | US-1 | IF-8 | AC-13, AC-31 | test |
| FR-027 | SRC-1 intro, scenario 4 | G-1 | US-1 | IF-8 | AC-3, AC-6, AC-7, AC-13, AC-46 | test |
| FR-028 | derived: FR-021 | G-1 | US-1 | IF-8 | AC-31 | test (server unit) |
| FR-029 | derived: FR-028 | G-1 | US-1 | IF-8 | AC-31 | test (server unit) |
| FR-030 | derived: FR-019 | G-1 | US-1 | IF-8 | AC-30 | test (server integration) |
| FR-031 | SRC-5; SRC-1 scenario 6 | G-3 | US-3 | IF-8 | AC-13, AC-45, AC-47 | test (server integration) |
| FR-032 | derived: FR-019 | G-1 | US-1 | IF-8 | AC-13, AC-27 | test |
| FR-033 | SRC-6; SRC-7 | G-2 | US-5 | IF-6, IF-7 | AC-25 | test (server integration) |
| FR-034 | SRC-6; SRC-1 bullet 5 | G-1 | US-1 | IF-1 | AC-26 | test (client unit) |
| FR-035 | SRC-6 | G-1 | US-1 | IF-7 | AC-26 | test (client unit) |
| FR-036 | SRC-6 | G-1 | US-1 | IF-1 | AC-26 | test (client unit) |
| FR-037 | SRC-6 | G-1 | US-1 | IF-6, IF-8 | AC-27 | test (client unit) |
| FR-038 | SRC-1 bullet 5 | G-1 | US-3 | IF-7 | AC-26, AC-37 | test (client unit) |
| FR-039 | SRC-6 | G-2 | US-5 | IF-4 | AC-29 | test (client unit) |
| FR-040 | SRC-3; SRC-1 bullet 6 | G-1 | US-4 | — | AC-32 | test (client unit) |
| FR-041 | SRC-3 | G-1 | US-4 | IF-9 | AC-32, AC-33 | test (client unit) |
| FR-042 | SRC-3 | G-1 | US-4 | IF-9 | AC-32 | test (client unit) |
| FR-043 | SRC-3 | G-1 | US-4 | IF-10 | AC-34 | test (server integration) |
| FR-044 | SRC-4 | G-1 | US-4 | IF-7 | AC-36 | test (client unit) |
| FR-045 | SRC-4; D-5 | G-1 | US-4 | IF-7 | AC-35, AC-36 | test |
| FR-046 | SRC-4 | G-1 | US-4 | IF-7 | AC-35 | test (server integration) |
| FR-066 | SRC-1 trends; D-5 | G-1 | US-4 | IF-7 | AC-26, AC-35 | test (server integration, client unit) |
| FR-047 | SRC-4 | G-1 | US-3 | — | AC-37 | test (client unit) |
| FR-048 | SRC-5; SRC-1 scenario 5 | G-1, G-3 | US-3 | IF-8 | AC-38, AC-47 | test (client unit) |
| FR-049 | SRC-1 trends | G-1 | US-3 | IF-8 | AC-38 | test (client unit) |
| FR-050 | SRC-1 scenario 4 | G-1 | US-1 | IF-7, IF-8, IF-9 | AC-26, AC-38 | test (client unit) |
| FR-051 | SRC-1 trends; SRC-4 | G-1 | US-6 | IF-7 | AC-39 | test (client unit) |
| FR-052 | SRC-1 trends | G-3 | US-6 | IF-7 | AC-39 | test (client unit) |
| FR-053 | SRC-1 trends | G-1 | US-6 | IF-7 | AC-39 | test (client unit) |
| FR-054 | SRC-1 AC | G-1 | US-1 | — | AC-40 | test (server integration) |
| FR-055 | SRC-1 verify | G-4 | US-7 | IF-13 | V-2, V-10 | measurement, inspection |
| FR-056 | SRC-1 verify | G-4 | US-7 | IF-13 | AC-1, AC-3, AC-5, AC-10, AC-12 | test (server unit) |
| FR-057 | SRC-1 extra hard gate | G-4 | US-7 | IF-12, IF-13 | V-7, V-8 | demonstration, inspection |
| FR-058 | derived: FR-057 | G-4 | US-7 | IF-12 | AC-43 | test (server unit) |
| FR-059 | SRC-1 extra hard gate | G-4 | US-7 | IF-12 | V-8 | inspection |
| FR-060 | SRC-1; SRC-10 | G-4 | US-7 | IF-12 | V-8 | inspection |
| FR-061 | SRC-10 | G-4 | US-7 | IF-12 | V-8 | demonstration |
| FR-062 | SRC-1 extra own skill | G-5 | US-8 | — | V-9 | demonstration |
| FR-063 | SRC-1 extra own skill | G-5 | US-8 | — | V-9 | inspection |
| FR-064 | SRC-1 extra own skill; D-8 | G-5 | US-8 | — | V-9 | demonstration |
| FR-067 | D-8 | G-5 | US-8 | — | V-9 | demonstration |
| FR-068 | D-9 | G-5 | US-8 | — | V-9 | inspection |
| FR-069 | D-10 | G-4 | US-7 | IF-13 | V-10 | inspection |
| FR-065 | derived: FR-001 | G-3 | US-1 | — | AC-41 | test (server integration) |
| NFR-001 | server AGENTS | G-3 | US-1 | IF-1..IF-10 | AC-17 | test (server integration) |
| NFR-002 | checklist §5a | G-2 | US-5 | IF-11 | AC-42 | test (client unit) |
| NFR-003 | server Insights 2026-12-05 | G-3 | US-1 | — | AC-44 | test (server unit) |
| NFR-004 | SRC-1 AC | G-1 | US-1 | IF-11 | AC-5, V-14 | test, measurement |
| NFR-005 | derived: FR-041..FR-046 | G-1 | US-4 | IF-1, IF-7..IF-9 | V-1 | measurement |
| NFR-006 | derived: FR-002 | G-2 | US-5 | IF-2, IF-9 | AC-15, AC-32 | test |
| NFR-007 | server Insights 2026-12-01 | G-1 | US-1 | IF-6 | AC-30, AC-31 | test |
| NFR-008 | client Insights 2026-12-02 | G-1 | US-3 | — | AC-37, V-11 | test, inspection |
| NFR-009 | client AGENTS | G-1 | US-4 | — | V-12 | inspection |
| NFR-010 | derived: FR-028..FR-030 | G-3 | US-1 | — | AC-44, V-13 | test, inspection |
| NFR-011 | CLAUDE.md | G-3 | US-7 | all | AC-12, V-10 | test, inspection |
| NFR-012 | derived: FR-006, FR-065 | G-3 | US-1 | IF-4 | AC-28, AC-41 | test |
| NFR-013 | SRC-1 verify | G-4 | US-7 | IF-13 | V-2 | measurement |
| NFR-014 | derived: FR-057 | G-4 | US-7 | IF-12 | AC-43, V-8, V-15 | test, measurement |
| EC-1 | derived: FR-009 | G-2 | US-2 | IF-5 | AC-19 | test |
| EC-2 | derived: FR-009 | G-2 | US-2 | IF-5 | AC-19 | test |
| EC-3 | FR-008 | G-2 | US-2 | IF-5 | AC-19, AC-20 | test |
| EC-4 | derived: FR-009 | G-2 | US-2 | IF-5 | AC-19 | test |
| EC-5 | SRC-1 verify | G-1 | US-1 | IF-6 | AC-10 | test |
| EC-6 | FR-006 | G-3 | US-5 | IF-8 | AC-28 | test |
| EC-7 | FR-024 | G-1 | US-1 | IF-6 | AC-14, AC-26 | test |
| EC-8 | §10.3 | G-1 | US-1 | — | AC-6 | test |
| EC-9 | §10.3 | G-1 | US-1 | — | AC-6 | test |
| EC-10 | §10.3 | G-1 | US-1 | — | AC-6 | test |
| EC-11 | §10.3 | G-1 | US-1 | — | AC-8 | test |
| EC-12 | §10.3 | G-1 | US-1 | — | AC-8 | test |
| EC-13 | §3 | G-1 | US-1 | — | AC-9 | test |
| EC-14 | FR-028 | G-1 | US-1 | IF-6 | AC-31 | test |
| EC-15 | FR-030 | G-1 | US-1 | — | AC-30 | test |
| EC-16 | FR-023 | G-1 | US-1 | IF-6 | AC-14, AC-27 | test |
| EC-17 | FR-043 | G-1 | US-4 | IF-10 | AC-34 | test |
| EC-18 | FR-049 | G-1 | US-3 | IF-8 | AC-38 | test |
| EC-19 | FR-048 | G-1 | US-3 | IF-8 | AC-38 | test |
| EC-20 | FR-051 | G-1 | US-6 | IF-7 | AC-39 | test |
| EC-21 | FR-015 | G-2 | US-5 | — | AC-22 | test |
| EC-22 | §9.3 | G-2 | US-5 | IF-2 | AC-15 | test |
| EC-23 | FR-003 | G-2 | US-5 | IF-2 | AC-15 | test |
| EC-24 | NFR-002 | G-2 | US-5 | — | AC-42 | test |
| EC-25 | FR-031 | G-3 | US-3 | IF-8 | AC-47 | test |
| EC-26 | §10.3 | G-3 | US-1 | IF-8 | AC-46 | test |
| EC-27 | FR-057 | G-4 | US-7 | IF-12 | V-7, V-8 | demonstration |
| EC-28 | FR-057 | G-4 | US-7 | IF-12 | V-8 | demonstration |
| EC-29 | FR-065 | G-3 | US-1 | — | AC-41 | test |
| EC-30 | FR-028 | G-1 | US-1 | IF-11 | AC-31 | test |
