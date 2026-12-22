# server — Insights

### 2026-11-27 - Run cost is computed by reviewer-core but discarded by the server
- **Category:** Problem
- **Where:** `server/src/modules/reviews/run-executor.ts:213`, `reviewer-core/src/review/run.ts:157-216`, `server/src/db/migrations/0009_complex_runaways.sql`
- **Evidence:** reviewer-core sums per-call `costUsd` (null if any call's price is unknown); run-executor destructures only `tokensIn, tokensOut, grounding`, and `agent_runs.cost_usd` was dropped in migration 0009, so cost never reaches DB, contracts (`RunStats`, `RunSummary`) or UI.
- **Suggestion:** To surface cost, persist `outcome.costUsd` via a NEW migration (0010+, never edit 0009) and add it to both vendored shared contract copies.

### 2026-11-27 - Follow-up: Run cost is computed by reviewer-core but discarded by the server
- **Category:** Problem
- **Refers to:** "2026-11-27 - Run cost is computed by reviewer-core but discarded by the server"
- **Update:** fixed
- **Evidence:** Migration `0010_safe_doctor_spectrum.sql` re-adds `agent_runs.cost_usd`; `run-executor.ts` passes `costUsd` to `completeAgentRun` and trace stats; exposed on `GET /pulls`, `/pulls/:id/runs`, `/runs/:id/trace`; `server/test/cost.it.test.ts` 3/3 green on real Postgres. Runs created before 0010 stay `null` (no token-based derivation, per `server/Specs/run-cost.md` F3).

### 2026-11-27 - Vendored @devdigest/shared copies have drifted between server and client
- **Category:** Contradiction
- **Where:** `server/src/vendor/shared/`, `client/src/vendor/shared/` (also recorded in `client/Insights.md`)
- **Evidence:** `git diff --no-index --stat server/src/vendor/shared client/src/vendor/shared` -> 5 files differ (`adapters.ts`, `contracts/eval-ci.ts`, `contracts/knowledge.ts`, `contracts/productionize.ts`, `contracts/trace.ts`), 112 lines removed on the client side. Cost contract fields had to be added to both copies by hand.
- **Suggestion:** Any contract change must be applied to BOTH copies and re-diffed; long term, reconcile the copies or generate one from the other.

### 2026-11-27 - Editing an already-applied migration is silently skipped on existing databases
- **Category:** Problem
- **Where:** `server/src/db/migrations/`, `server/node_modules/drizzle-orm/pg-core/dialect.js:44-72`
- **Evidence:** drizzle-orm 0.45.4 migrator applies only journal entries whose `when` is newer than the last applied `created_at`; the stored hash is never re-checked. CI and testcontainers start from an empty DB, so an edited old migration passes tests but never runs on dev/prod DBs.
- **Suggestion:** Never edit an applied migration; always add a new one (`pnpm db:generate`). Reviewers should reject diffs touching existing `migrations/*.sql`.

### 2026-11-27 - No record groups a multi-agent review; reviews.run_id has no FK
- **Category:** Problem
- **Where:** `server/src/db/schema/reviews.ts:19`, `server/src/modules/pulls/routes.ts:114-130`, `server/src/modules/reviews/repository/run.repo.ts:70-77`
- **Evidence:** One `reviews` row per agent run; "latest review" (Score, Cost on the PR list) is the single newest agent run, not all agents of one review pass. `reviews.run_id` is a plain uuid without FK, so `deleteAgentRun` must delete the review explicitly to avoid orphaned findings.
- **Suggestion:** If "review = all agents run together" is ever required, add a review-session/group id first; any new code deleting runs must also clean up `reviews` manually.

### 2026-11-27 - Reviewing the seeded PR #482 reviews an empty diff
- **Category:** Problem
- **Where:** `server/src/db/seed.ts:119-124`, `server/src/modules/reviews/diff-loader.ts:12-30`
- **Evidence:** Seeded `pr_files` have no `patch`, and `acme/payments-api` is not a real GitHub repo, so `loadDiff` falls back to `diffFromPrFiles` -> 0 files. A real run in the isolated stack logged "Diff ready — 0 changed file(s)", approved with 0 findings and cost $0.000; with patches added it reviewed 4 files (4 findings, $0.001).
- **Suggestion:** Add `patch` text to the seeded `pr_files` so a "Run Review" on the demo PR is meaningful; until then demos use `.claude/skills/feature-demo-pr/fixtures/run-cost.sql`.

### 2026-11-29 - Run-cost implementation deviates from its spec (list query, unit test)
- **Category:** Contradiction
- **Where:** `server/Specs/run-cost.md` §4 N4, §5, §7; `server/src/modules/pulls/routes.ts:132-144`
- **Evidence:** The spec says "extend the latest-review query … join `agent_runs.cost_usd`" and "reuse the existing single IN query", but the code adds a second `IN` query on `agent_runs` (still no N+1). Spec §7 also plans a run-executor unit test (completed → cost, failed → null); none exists — both cases are only covered by `test/cost.it.test.ts` (3/3 green, needs Docker).
- **Suggestion:** Either update the spec to the two-query approach or switch to a `leftJoin`; add the hermetic run-executor unit test so cost persistence is checked without Docker.

### 2026-12-01 - A failed background job becomes an unhandled rejection
- **Category:** Problem
- **Where:** `server/src/platform/jobs.ts:59-100`; callers `server/src/modules/repos/service.ts:69`, `server/src/modules/repo-intel/routes.ts:53`
- **Evidence:** The `catch` block marks the `jobs` row as failed and then `throw err`. The resulting `done` promise is returned, but a grep for `.done` across `src/` and `test/` finds no consumer. A single failed clone or index job therefore rejects with no handler, and Node 22 crashes on that by default.
- **Suggestion:** Treat failure as state: don't rethrow inside the runner, since the row already records it. Or attach `.catch` at enqueue. Add a test that a failing handler doesn't reject.

### 2026-12-01 - Agents can link skills from another workspace
- **Category:** Problem
- **Where:** `server/src/modules/agents/repository.ts:208-235` (`linkSkill`, `setSkills`), `server/src/modules/agents/service.ts:148-172`
- **Evidence:** Both insert any `skillId` into `agent_skills` without checking `skills.workspace_id` (`db/schema/skills.ts:7`). This breaks the AGENTS.md rule that repository methods take `workspaceId` and filter explicitly.
- **Suggestion:** Verify ownership in the service before linking (`count where workspace_id = ws and id in (...)`), and add a test with a foreign skill id.

### 2026-12-01 - Run events/cancel/trace and repo-intel state/resync are not workspace-scoped
- **Category:** Problem
- **Where:** `server/src/modules/reviews/routes.ts:48-52,114-126`, `server/src/modules/reviews/repository/run.repo.ts:94,187`, `server/src/modules/repo-intel/routes.ts:38-39,53-55`
- **Evidence:** These handlers call `getContext` but drop `workspaceId`. `cancelRunIfRunning(runId)`, `getRunTrace(runId)` and `getIndexState(repoId)` look up by id only.
- **Suggestion:** Pass `workspaceId` through, and filter `agent_runs.workspace_id` / check repo ownership before acting.

### 2026-12-01 - 5xx responses leak raw driver and GitHub error messages
- **Category:** Problem
- **Where:** `server/src/app.ts:174-177`, `server/src/modules/pulls/routes.ts:334-335`
- **Evidence:** The central error handler sends `e.message` with status 500, so Postgres and driver texts reach the client. The pulls route returns `cause: String(err)` from GitHub failures.
- **Suggestion:** Send a generic message for 5xx and keep the details in `req.log.error` only.

### 2026-12-01 - Four modules query Drizzle directly from routes (Onion violation)
- **Category:** Improvement
- **Where:** `server/src/modules/pulls/routes.ts:28-266` (~12 `container.db` calls), `settings/routes.ts:30-65`, `polling/routes.ts:22-63`, `workspace/routes.ts:18-21`
- **Evidence:** These routes import `db/schema` and do upserts, joins and fallbacks in the handler. The PR upsert is duplicated between `pulls` and `polling` and has already drifted (polling omits `openedAt`). `modules/repos/` is the only module that follows route → service → repository.
- **Suggestion:** Refactor each in its own PR to `PullsService`/`PullSyncService` plus repositories, following `.claude/skills/onion-architecture` §5–§7. Use the `repos` module as the template.

### 2026-12-01 - No transactions anywhere; the agent version bump races
- **Category:** Problem
- **Where:** `server/src/modules/reviews/run-executor.ts:218-254`, `server/src/modules/pulls/routes.ts:197-231`, `server/src/modules/agents/repository.ts:85-145`
- **Evidence:** A grep for `transaction(` in `server/src` finds nothing. The writes for review + findings + markReviewed + completeAgentRun are separate statements. The agent version bump is read-modify-write, so two concurrent PUTs get the same `nextVersion` and `onConflictDoNothing` drops a snapshot.
- **Suggestion:** Have services own `db.transaction`, with repositories accepting `tx`. Bump the version with `version = version + 1 ... returning`.

### 2026-12-01 - README claims response serialization from schemas, but no route declares one
- **Category:** Contradiction
- **Where:** `server/README.md` (Stack), `server/src/app.ts:66`; all `server/src/modules/*/routes.ts`
- **Evidence:** A grep for `response:` in the route files finds nothing. The serializer compiler is wired, but nothing uses it, so responses can carry extra fields. Also, `reviews/routes.ts:32` calls `RunRequest.parse()` inside the handler, which contradicts the AGENTS.md rule against parsing in handlers.
- **Suggestion:** Add `response: { 200: Contract }` route by route, and move `RunRequest` into `schema.body`.

### 2026-12-01 - Follow-up: No transactions anywhere; the agent version bump races
- **Category:** Problem
- **Refers to:** "2026-12-01 - No transactions anywhere; the agent version bump races"
- **Update:** new evidence
- **Evidence:** In `server/src/modules/pulls/routes.ts:193-234`, one `try` wraps both the GitHub fetch and the delete-then-insert of `pr_files`/`pr_commits`. If an insert fails after the delete, the `catch` logs "GitHub … offline" and serves the persisted rows, which are now empty, as if that were normal. The DB failure is masked and the PR's files are lost until the next successful refresh. Two independent refactor plans found this on 2026-12-01.

### 2026-12-02 - Linked agent skills are silently ignored at run time
- **Category:** Problem
- **Where:** `server/src/modules/reviews/run-executor.ts:191,427`, `server/src/platform/trace-builder.ts:61`, `server/src/modules/agents/repository.ts:148-165,229-235`
- **Evidence:** `reviewPullRequest` is called without `skills` even though reviewer-core supports them (`reviewer-core/src/prompt.ts:88,109`), and the trace hard-codes `prompt_assembly.skills: null`. So `POST /agents/:id/skills` links rows that never reach a prompt. `setSkills` also doesn't bump the agent version, so the `agent_versions.config_json.skills` snapshot goes stale.
- **Suggestion:** Load the enabled linked skills in order and pass them to the engine, record them in the trace, and bump the agent version when links change. This is planned in `server/Specs/skills.md` §5.3–5.4.

### 2026-12-02 - Agent snapshot is not transaction-aware; skills spec relies on it inside a transaction
- **Category:** Problem
- **Where:** `server/src/modules/agents/repository.ts:148-165` (`snapshotVersion`), `:204-207` (`skillIdsForAgent`), `server/Specs/skills.md` F6, F8, §5.3
- **Evidence:** `snapshotVersion` reads the links through `this.db` and inserts with `onConflictDoNothing`. The spec wants skill delete and `setSkills` to bump agent versions "in one transaction". Called as-is from a transaction, the snapshot would read the links from before the uncommitted delete, or be dropped silently on a version conflict. The FK cascade also removes `agent_skills` rows, so the affected agent ids are gone unless they are selected before the delete.
- **Suggestion:** Add one `bumpVersionAndSnapshot(tx, agentId)` to the agents repository (atomic `version = version + 1 … returning`, links read through `tx`), and use it from agent update, `setSkills` and skill delete. Collect the affected agent ids before deleting the skill.

### 2026-12-02 - Skills specs disagree on the import size limit; no total skills budget per run
- **Category:** Contradiction
- **Where:** `client/Specs/skills.md` §4 (import: up to 100 KB), `server/Specs/skills.md` N4 (`body` 1–20,000 chars), `reviewer-core/src/review/run.ts:172` (also recorded in `client/Insights.md` and `reviewer-core/Insights.md`)
- **Evidence:** A file between 20,000 chars and 100 KB passes the client check and is then rejected by the server with 422. Separately, the spec limits one body but not the number of linked skills or their total size, and in map-reduce mode `assemblePrompt` runs once per file with the same `promptParts`, so the skills text is sent in every call.
- **Suggestion:** Use one shared limit for import and body. Add a cap on skills per agent and on total skill characters, and write a run-log event when the cap is hit.

### 2026-12-03 - The Settings → Models choice was read by no feature until Conventions
- **Category:** Problem
- **Where:** `server/src/modules/settings/feature-models.ts` (`getFeatureModelOverride`, `resolveFeatureModel`), `server/src/modules/conventions/service.ts`
- **Evidence:** A grep for `resolveFeatureModel|getFeatureModelOverride` outside `feature-models.ts` found 0 callers before this change. The Settings UI saved `feature_models`, but no feature read it, so choosing a model did nothing. The registry default for conventions is `openai/gpt-5.4`, which fails without an OpenAI key. `test/conventions.it.test.ts` now asserts that the override is the model used.
- **Suggestion:** Any new system-LLM feature (onboarding, intent, risk brief, conformance) must resolve its model through `getFeatureModelOverride(...) ?? defaultFeatureModel(id)`, with a test like the conventions one.

### 2026-12-03 - The dev API watcher can die silently mid-edit
- **Category:** Problem
- **Where:** `scripts/dev.sh` (API started with `tsx watch`), `server/src/server.ts`
- **Evidence:** During multi-file edits the `tsx watch` parent stayed alive but nothing listened on :3001 (`lsof` empty, `curl` exit 7). The same code started fine on :3199 (`/health` ok). `touch src/server.ts` made the watcher restart and recovered it.
- **Suggestion:** If the UI suddenly can't reach the API after edits, check `lsof -iTCP:3001` and touch `server/src/server.ts` before debugging code.

### 2026-12-03 - Follow-up: Run events/cancel/trace and repo-intel state/resync are not workspace-scoped
- **Category:** Problem
- **Refers to:** "2026-12-01 - Run events/cancel/trace and repo-intel state/resync are not workspace-scoped"
- **Update:** new evidence
- **Evidence:** The **trace** part is fixed: `GET /runs/:id/trace` passes `workspaceId` and `getRunTrace` joins `run_traces` to `agent_runs.workspace_id`, on `feat/skills` and on `feature/run-cost` (`ced846a`, cross-workspace 404 test in `test/cost.it.test.ts`). Events/cancel (`cancelRunIfRunning`) and repo-intel are still unscoped. `.claude/skills/pr-self-review/baseline.json:9` still says "trace not workspace-scoped", so the baseline would now excuse a NEW unscoped trace query; narrow that note to events/cancel when the baseline is next edited by a person.

### 2026-12-04 - Run-cost code puts business rules in the reviews repositories
- **Category:** Improvement
- **Where:** `server/src/modules/reviews/repository/run.repo.ts:203-205`, `server/src/modules/reviews/repository/review.repo.ts:235-242`, `server/src/modules/pulls/routes.ts:27`
- **Evidence:** `getRunTrace` fills `stats.cost_usd` for old traces in the repository and casts `row.trace as RunTrace` without validation; onion-architecture SKILL.md:68 names "fall back for old traces" as the service's call. `prListSummaries` counts, ranks (`SEVERITY_RANK` + confidence) and caps previews in the repository while `ReviewService.prListSummaries` only passes through. `new ReviewService(container)` is built in 3 places (`app.ts:82`, `pulls/routes.ts:27`, `reviews/routes.ts:22`). Found by the architecture-reviewer agent on merged PR #1 and checked against the code; PR #1 had passed pr-self-review.
- **Suggestion:** Repositories return raw rows (`{ trace, costUsd }`, latest review + findings); move the trace fallback into `ReviewService.getRunTrace` with `RunTrace.safeParse`, and the count/rank/cap into a pure helper with a unit test; expose a `container.reviews` getter.

### 2026-12-04 - Intent layer: blob-URL ref is one segment, forReview takes prId, github_error never emitted
- **Category:** Problem
- **Where:** `server/src/modules/intent/helpers.ts` (blob ref parsing), `server/src/modules/intent/service.ts` (`IntentFailureReason`, `forReview`)
- **Evidence:** A `github.com/<o>/<r>/blob/<ref>/<path>` link is parsed assuming the ref is ONE segment, so `blob/feature/x/docs/p.md` fetches path `x/docs/p.md` (doc_unavailable instead of the doc). `github_error` is in the reason enum and the plan's logging spec but GitHub failures degrade to DB/unresolved refs, so it is never emitted. `forReview` takes `(workspaceId, prId, diffFiles, log)`, not the plan's `(ws, pull, repo, diff, log)`; the service reloads the pull via `loadPullContext`.
- **Suggestion:** Resolve slash-containing refs (try progressively longer ref prefixes, or drop the ref and use the head SHA with the longest `docs/`-like suffix); remove `github_error` or emit it; keep the spec's signature note.

### 2026-12-04 - POST with an empty body arrives as null under fastify-type-provider-zod
- **Category:** Problem
- **Where:** `server/src/modules/intent/routes.ts` (POST `/pulls/:id/intent`)
- **Evidence:** `body: IntentDeriveRequest.optional()` returned 422 "Expected object, received null" for a bodyless POST (integration test); `.nullish()` fixes it. Unit tests via mocks never hit this.
- **Suggestion:** Use `.nullish()` for any optional route body, and cover the bodyless call in an `app.inject` test.

### 2026-12-04 - Intent layer: executor imports intent helpers, upsert lacks workspaceId, doc size limit duplicated
- **Category:** Problem
- **Where:** `server/src/modules/reviews/run-executor.ts:11`, `server/src/modules/intent/repository.ts:95`, `server/src/adapters/github/contents.ts:16`, `server/src/modules/intent/service.ts:320`
- **Evidence:** Architecture-reviewer agent on the uncommitted Intent Layer change, re-checked with grep: run-executor imports `toPromptIntent` from `../intent/helpers.js` (onion §10 cross-module internals); `IntentRepository.upsert(prId, v)` takes no `workspaceId` while the file header claims every method checks ownership via `pull_requests` (safe only because `IntentService.derive` calls `loadPullContext` first); `toRepoFile` returns null above 100 KB, so with the real adapter `service.ts:320`'s `doc_too_large` branch is unreachable and oversize docs show as `doc_unavailable` — only `MockGitHubClient` (no size cap) exercises it.
- **Suggestion:** Return `promptIntent` from `IntentService.forReview` and drop the helpers import; give `upsert` a `workspaceId` scoped like `setHeadSha`; keep the size rule in the service (adapter returns `size`, only a hard safety cap above the domain limit). Add a follow-up here when fixed.

### 2026-12-04 - Follow-up: 2026-12-04 - Intent layer: executor imports intent helpers, upsert lacks workspaceId, doc size limit duplicated
- **Category:** Problem
- **Refers to:** "2026-12-04 - Intent layer: executor imports intent helpers, upsert lacks workspaceId, doc size limit duplicated"
- **Update:** fixed
- **Evidence:** `ForReviewResult.promptIntent` now computed in `intent/service.ts` (executor no longer imports `intent/helpers`); `IntentStore.upsert(workspaceId, prId, v)` checks `pull_requests.workspace_id`; `toRepoFile` returns oversize files with `size` and empty content up to a 1 MB hard cap, and `service.ts` alone classifies `doc_too_large`. Covered by `test/intent-service.test.ts` and `test/github-contents.test.ts`.

### 2026-12-05 - Intent layer: duplicated "level none" prompt rule, route builds the log, errors classified by message regex
- **Category:** Improvement
- **Where:** `server/src/modules/intent/helpers.ts:522`, `reviewer-core/src/prompt.ts:161`, `server/src/modules/intent/routes.ts:31-53`, `server/src/modules/intent/service.ts:88-93`
- **Evidence:** Architecture-reviewer on commit 8366c58, quotes re-checked: `toPromptIntent` returns null for `confidence_level === 'none'` and reviewer-core `renderIntent` repeats the same check (rule in two rings, see reviewer-core/Insights.md); the POST handler builds a 10-field `req.log.info` so `deriveForPull` returns `{response, latencyMs}` only for logging (introduced by fix round 1, AC5); `isTimeout`/`isSchema` regex-match vendor `err.message` to pick `timeout|schema_error|llm_error`, so a provider rewording changes the trace reason.
- **Suggestion:** Keep the "none" rule only in reviewer-core and make `toPromptIntent` a plain mapper; log inside `IntentService.deriveForPull` and return `PrIntentResponse`; have LLM adapters throw typed errors (`kind: 'timeout'|'schema'`) and map on the type.

### 2026-12-05 - Follow-up: Intent layer: duplicated "level none" prompt rule, route builds the log, errors classified by message regex
- **Category:** Improvement
- **Refers to:** "2026-12-05 - Intent layer: duplicated "level none" prompt rule, route builds the log, errors classified by message regex"
- **Update:** fixed
- **Evidence:** Parts 1 and 2 fixed: `toPromptIntent` is now a plain mapper (null only without a record; reviewer-core `renderIntent` alone omits level 'none'); `deriveForPull(ws, prId, force, log?)` logs and returns `PrIntentResponse`, the POST handler is a single service call. Part 3 (regex error classification in `service.ts:88-93`) still present — deferred, needs typed errors from the LLM port. server 306, client 199, reviewer-core 53 tests pass; typechecks clean.

### 2026-12-05 - Follow-up: Intent layer: duplicated "level none" prompt rule, route builds the log, errors classified by message regex
- **Category:** Improvement
- **Refers to:** "2026-12-05 - Intent layer: duplicated "level none" prompt rule, route builds the log, errors classified by message regex"
- **Update:** new evidence
- **Evidence:** Architecture re-review of the part-2 fix: the moved `intent: derived` log had no hermetic test and the `ForReviewResult.promptIntent` doc still described the removed rule. Added `deriveForPull logs ids/counts/model/cost only…` in `server/test/intent-service.test.ts` (asserts exact log keys, miss→hit, no summary text) and reworded the comment in `service.ts`. Part 3 (regex error classification) remains open.

### 2026-12-05 - Follow-up: Intent layer: blob-URL ref is one segment, forReview takes prId, github_error never emitted
- **Category:** Problem
- **Refers to:** "2026-12-04 - Intent layer: blob-URL ref is one segment, forReview takes prId, github_error never emitted"
- **Update:** fixed
- **Evidence:** Blob-ref part partly fixed: `blobPath` in `server/src/modules/intent/helpers.ts` strips the PR's own head branch (slashes allowed) before the path; `collectRefs` passes `branch` to `extractRefs`. Links to OTHER slash-containing branches are still read as a one-segment ref (would need GitHub ref lookups). Test `blob links on the PR branch with a slash…` in `server/test/intent-helpers.test.ts`. `github_error` still never emitted.

### 2026-12-05 - Intent model resolution re-implements resolveFeatureModel in the container
- **Category:** Improvement
- **Where:** `server/src/platform/container.ts:126-128`, `server/src/modules/settings/feature-models.ts:51-57`
- **Evidence:** `resolveModel` in the intent wiring is `(await getFeatureModelOverride(this, ws, 'review_intent')) ?? defaultFeatureModel('review_intent')`, the same override-else-default rule `resolveFeatureModel` already implements. Found by the new-flow architecture review of 8366c58 (2026-12-05), re-checked by reading both files.
- **Suggestion:** `resolveModel: (ws) => resolveFeatureModel(this, ws, 'review_intent')`, so every system-LLM feature resolves its model through one function.

### 2026-12-05 - Follow-up: Intent layer: executor imports intent helpers, upsert lacks workspaceId, doc size limit duplicated
- **Category:** Problem
- **Refers to:** "2026-12-04 - Intent layer: executor imports intent helpers, upsert lacks workspaceId, doc size limit duplicated"
- **Update:** disagree
- **Evidence:** The size-limit part is only half fixed: `doc_too_large` is now decided in the service, but `adapters/github/contents.ts:4` `MAX_FILE_BYTES = 100_000` still drops content above 100 KB while `intent/constants.ts:16` `MAX_DOC_RAW_BYTES = 100_000` is the service limit. Raising only the service limit would accept docs between the two limits as `linked_doc` sources with empty content. Suggest: adapter drops content only above `HARD_FILE_CAP_BYTES`, or the service treats `size > 0 && content === ''` as `doc_too_large`.

### 2026-12-05 - Follow-up: Intent model resolution re-implements resolveFeatureModel in the container
- **Category:** Improvement
- **Refers to:** "2026-12-05 - Intent model resolution re-implements resolveFeatureModel in the container"
- **Update:** fixed
- **Evidence:** `container.ts` intent wiring is now `resolveModel: (ws) => resolveFeatureModel(this, ws, 'review_intent')`; `intent.it.test.ts` (a) still asserts the Settings override is the model called. Server 308 tests pass.

### 2026-12-05 - Follow-up: Intent layer: executor imports intent helpers, upsert lacks workspaceId, doc size limit duplicated
- **Category:** Problem
- **Refers to:** "2026-12-04 - Intent layer: executor imports intent helpers, upsert lacks workspaceId, doc size limit duplicated"
- **Update:** fixed
- **Evidence:** `MAX_FILE_BYTES` removed from `adapters/github/contents.ts`; `toRepoFile` now withholds content only above `HARD_FILE_CAP_BYTES` (1 MB), so `intent/constants.ts` `MAX_DOC_RAW_BYTES` is the single doc limit. `intent-service.test.ts` sends a real 150 KB file through `toRepoFile` and expects `doc_too_large`.

### 2026-12-05 - run_traces.prompt_assembly keeps full prompt text while logs are content-free
- **Category:** Problem
- **Where:** `server/src/modules/reviews/run-executor.ts` (`prompt_assembly: outcome.assembly`), `server/src/app.ts` (`LOG_REDACT_PATHS`)
- **Evidence:** `prompt.assembled` records (pino) carry sizes only, but `saveRunTrace` still stores the whole assembly (system, skills, specs, diff text) in `run_traces`. Also pino redact strips keys named `preview`, `text`, `content`, `body`, `diff` anywhere up to 3 levels deep, so any new log field with those names silently disappears (verbose previews therefore use `sample`).
- **Suggestion:** Decide separately whether the trace should keep the diff/user text; when adding log fields, avoid the names in `LOG_REDACT_PATHS`.

### 2026-12-05 - prompt.assembled travels as an untyped progress event; section sizing exists twice
- **Category:** Problem
- **Where:** `server/src/modules/reviews/run-executor.ts:255-258`, `server/src/platform/prompt-log.ts:42`, `reviewer-core/src/prompt.ts:389`
- **Evidence:** Architecture review of the uncommitted prompt-logging change: the core emits the log record via `emit('tool', …, {event:'prompt.assembled', …})` and the executor detects it by the magic string and casts `e.data` unchecked; it stays out of SSE/Live Log only because this executor filters it, so any other `onEvent` consumer that sets `promptLog` would show it as a normal tool event. `sizedSection` (server, chars/4) duplicates the core's sizing (injected tokenizer), so `totalTokens` differs in meaning between review and intent/conventions records. See reviewer-core/Insights.md.
- **Suggestion:** Typed `ReviewInput.promptLog.onPrompt(record)` callback instead of `emit`; one exported sizing helper in reviewer-core used by intent/conventions with `container.tokenizer.count` where available.

### 2026-12-05 - Follow-up: prompt.assembled travels as an untyped progress event; section sizing exists twice
- **Category:** Improvement
- **Refers to:** "2026-12-05 - prompt.assembled travels as an untyped progress event; section sizing exists twice"
- **Update:** fixed
- **Evidence:** `ReviewInput.promptLog.onPrompt(PromptLogRecord)` replaces the emit (reviewer-core/src/review/run.ts); `sizeSection` is exported from reviewer-core and used by describePrompt, intent and conventions (tokenizer wired via container). Verbose now needs NODE_ENV explicitly `development` in the raw env (zod default had made unset look like dev). Tests pass in both packages.

### 2026-12-05 - Dev-mode pino-pretty transport and the test logStream cannot be combined
- **Category:** Problem
- **Where:** `server/src/app.ts:78-82` (`BuildAppOptions.logStream`, `transport: pino-pretty` when development)
- **Evidence:** While adding the verbose prompt-log test (fix round F6), a `NODE_ENV=development` app with a custom `logStream` could not capture output: pino rejects a `stream` together with a `transport`. The test therefore builds a `NODE_ENV=test` config and sets `promptLogVerbose` directly, so the development-only gate is covered by `loadConfig` unit tests, not by an end-to-end dev-mode app test.
- **Suggestion:** When `logStream` is given, skip the pretty transport (stream wins), so dev-mode logging can be tested end to end; until then, test dev-only logging paths via config overrides.

### 2026-12-05 - Intent output language is not pinned; the cheap model answered in Chinese
- **Category:** Problem
- **Where:** `server/src/modules/intent/prompt.ts` (system prompt has no language rule), `pr_intent` row of PR #482 in the dev DB
- **Evidence:** A forced re-derive of seeded PR #482 via `deepseek/deepseek-v4-flash` on 2026-12-05 stored summary, in_scope and evidence in Chinese ("添加速率限制到公共API端点…") although title and body are English; the same PR derived in English earlier. `grep -i "english\|language" src/modules/intent/prompt.ts` → no match. The Intent card and the review prompt then carry Chinese text.
- **Suggestion:** Add "Write every field in the language of the PR title/description (default English)" to the intent system prompt, and a test that the instruction is present.

### 2026-12-05 - MAX_DOCS keeps the first 3 linked docs by order of appearance, so a PR's main spec can be dropped
- **Category:** Problem
- **Where:** `server/src/modules/intent/helpers.ts:225` (`docs.slice(MAX_DOCS)` → `over_limit`), `server/src/modules/intent/constants.ts:15`
- **Evidence:** Live derive of Kass271/dev-digest PR #1 (2026-12-05): loaded `reviewer-core/Specs/review-engine.md` and `server/Specs/pr-list-findings.md`, while the feature's own specs `server/Specs/run-cost.md` and `client/Specs/run-cost.md` went to `unresolved_refs` as `over_limit` (10 refs, the `MAX_UNRESOLVED` cap, so a third kept-but-unavailable doc is not visible either). The intent was still accurate because the 8 000-char description carried it.
- **Suggestion:** Rank doc refs before capping (e.g. `Specs/`/`docs/` paths and names matching the branch or title first, root workflow files last), and surface `over_limit` docs in the Intent card.

### 2026-12-05 - Intent route log uses the key `level`, which overwrites pino's level
- **Category:** Problem
- **Where:** `server/src/modules/intent/service.ts:151` (`level: r.confidence_level` inside `log?.info({...}, 'intent: derived')`)
- **Evidence:** In the dev log the line prints as `USERLVL (…): intent: derived` instead of `INFO`; in JSON output the record's `level` becomes `"high"`, so level filters and aggregators misclassify it.
- **Suggestion:** Rename the field to `confidenceLevel`.

### 2026-12-05 - Follow-up: A failed background job becomes an unhandled rejection
- **Category:** Problem
- **Refers to:** "2026-12-01 - A failed background job becomes an unhandled rejection"
- **Update:** still present
- **Evidence:** 2026-12-05: a second API instance (port 3011) refreshing Kass271/dev-digest while the :3001 instance fetched the same clone failed with `cannot lock ref 'refs/remotes/origin/main'` from `adapters/git/simple-git.ts:187` `fetch()`; the GitError was not caught and the process exited (Node v24.21.0). One failed fetch kills the API, including in-flight reviews.

### 2026-12-05 - Follow-up: Intent output language is not pinned; the cheap model answered in Chinese
- **Category:** Problem
- **Refers to:** "2026-12-05 - Intent output language is not pinned; the cheap model answered in Chinese"
- **Update:** fixed
- **Evidence:** `INTENT_SYSTEM` in `src/modules/intent/prompt.ts` now tells the model to write in the language of the PR title/description (English when unclear); asserted in `test/intent-helpers.test.ts` (buildIntentMessages).

### 2026-12-05 - Follow-up: MAX_DOCS keeps the first 3 linked docs by order of appearance, so a PR's main spec can be dropped
- **Category:** Problem
- **Refers to:** "2026-12-05 - MAX_DOCS keeps the first 3 linked docs by order of appearance, so a PR's main spec can be dropped"
- **Update:** fixed
- **Evidence:** `extractRefs` in `src/modules/intent/helpers.ts` now ranks docs with `scoreDoc` (branch/title token +3, Specs/docs folder +2, root process files -2, stable) before the cap; test with a PR #1-like body keeps both run-cost specs. Surfacing over_limit docs in the Intent card is still open.

### 2026-12-05 - Follow-up: Intent route log uses the key `level`, which overwrites pino's level
- **Category:** Problem
- **Refers to:** "2026-12-05 - Intent route log uses the key `level`, which overwrites pino's level"
- **Update:** fixed
- **Evidence:** `src/modules/intent/service.ts` log field renamed to `confidenceLevel`; `test/intent-service.test.ts` updated. The run-record `record?.()` payload at service.ts:203 still has `level:` (a record-sink field, not a pino log object; left unchanged). No other `log.*({ level: })` keys found in `src/` (`app.ts:77` is pino config).

### 2026-12-05 - depgraph adapter contains a raw NUL byte, so git and tools treat it as binary
- **Category:** Problem
- **Where:** `src/adapters/depgraph/index.ts:93` (edge dedupe key `${from}<NUL>${to}`)
- **Evidence:** `grep -naP '\x00'` hits only line 93; `file` reports `data`; `git show --numstat` prints `-	-` for it, so its diffs appear as "Binary files differ" (pr-self-review subagents and DevDigest's own diff view cannot see changes), and Claude's Edit/Write refuse the file.
- **Suggestion:** Write the separator as the escape `\0` (or `'\u0000'`) instead of a literal NUL byte; same runtime key, plain-text file. Required before any edit there (e.g. the Java import graph in `Specs/java-angular-review-support.md`).

### 2026-12-05 - Follow-up: depgraph adapter contains a raw NUL byte, so git and tools treat it as binary
- **Category:** Problem
- **Refers to:** "2026-12-05 - depgraph adapter contains a raw NUL byte, so git and tools treat it as binary"
- **Update:** fixed
- **Evidence:** Line 93 now reads `${from}\0${to}` (escape, identical runtime key, checked with node); `file` reports UTF-8 text. The fixing diff itself still shows as binary (old blob had the NUL); later diffs are text. `pnpm typecheck` clean; `pnpm test` 327/328, the one failure `test/cost.it.test.ts` passed on rerun (testcontainers flake, unrelated).

### 2026-12-05 - Review re-derives the intent the route derived a minute earlier (file list differs)
- **Category:** Problem
- **Where:** `server/src/modules/intent/service.ts:345-356` (`files = diffFiles ?? ctx.files`, replaced by GitHub's `d.files` only when no `diffFiles`), `server/src/modules/reviews/run-executor.ts:112` (`forReview(..., diff.files, ...)`)
- **Evidence:** Live on Kass271/dev-digest PR #1 (2026-12-05, same head SHA): `POST /pulls/:id/intent` logged a `prompt.assembled` intent record with 7,996 tokens; the review started right after logged a second intent record with 7,917 tokens and a paid derive (about $0.0005) instead of a cache hit. The route builds the file list from GitHub's PR files, the review from the local git diff; the lists differ, so `input_hash` differs. Exact differing entries were not traced.
- **Suggestion:** Hash a file list from one source (or leave files out of `input_hash` and key on head SHA + text inputs), and add a test that route-derive followed by `forReview` on the same head is a cache hit.

### 2026-12-06 - PR files stop at 100 and Smart Diff sees only what GET /pulls/:id persisted
- **Category:** Problem
- **Where:** `server/src/adapters/github/octokit.ts:81-85` (`pulls.listFiles`, one call, `per_page: 100`), `server/src/modules/pulls/routes.ts:156-210` (refresh + persist `pr_files`), `server/src/modules/smart-diff/service.ts` (`getPrFiles`)
- **Evidence:** Live on Kass271/dev-digest 2026-12-06: PR #3 header shows 112 files (`files_count`) but `detail.files`, the Files changed tab ("100 files · +9720 −83") and smart-diff have 100; the review diff (local git) is not capped. `GET /pulls/:id/smart-diff` for PR #1 and #3 returned `groups: []` until `GET /pulls/:id` had run once, since only that route writes `pr_files`.
- **Suggestion:** Paginate `listFiles` (`octokit.paginate`, GitHub max 3000) and show "showing N of M files" when capped; callers of smart-diff outside the PR page must refresh the PR detail first (or the service should refresh when `pr_files` is empty).

### 2026-12-08 - Persistent blast caps callers at 20 in total, not per symbol, and reports no truncation
- **Category:** Problem
- **Where:** `server/src/modules/repo-intel/service.ts:386` (`callers.slice(0, MAX_CALLERS_PER_SYMBOL)`), `server/src/modules/repo-intel/constants.ts:30`, `server/src/modules/blast/helpers.ts` (`buildBlastResponse`)
- **Evidence:** Live `GET /pulls/:id/blast` on Kass271/dev-digest PR #3 (full index, 2026-12-08): 40 changed symbols, exactly 20 callers in 10 files. The slice runs on the combined list sorted by rank, so low-rank symbols lose all callers; `BlastResult` has no `truncated` field, so the summary ("40 changed symbols, 20 callers in 10 files.") and the UI counters understate without saying so.
- **Suggestion:** Cap per `viaSymbol` (as the constant's name says) or add `truncated: boolean` to `BlastResult` and `BlastResponse` (both vendored copies), and have the summary say "at least N callers" when it is set.

### 2026-12-08 - Follow-up: PR files stop at 100 and Smart Diff sees only what GET /pulls/:id persisted
- **Category:** Problem
- **Refers to:** "2026-12-06 - PR files stop at 100 and Smart Diff sees only what GET /pulls/:id persisted"
- **Update:** new evidence
- **Evidence:** `GET /pulls/:id/blast` (`server/src/modules/blast/service.ts`) reads the same `pr_files`, so it has the same 100-file cap and returns "No changed symbols found." for a PR that was never opened. The MCP `get_blast_radius` tool says so in its `hint` instead of warming the PR.

### 2026-12-08 - intent.it.test.ts (f) can flake in a full-suite run
- **Category:** Problem
- **Where:** `server/test/intent.it.test.ts` (`runReview` → `waitForPrRuns`, then `GET /runs/:id/trace`)
- **Evidence:** One full `pnpm test` run (2026-12-08) failed (f) with `TypeError: Cannot read properties of undefined (reading 'status')`. The test passed 3/3 when run alone and in a full rerun, and passed on the stashed code. The test touches no blast code. It looks like a timing race under Testcontainers load (cf. the `cost.it.test.ts` flake noted 2026-12-05).
- **Suggestion:** Rerun before you debug. To fix it, have `waitForPrRuns` wait for the run's `status` to be terminal and for its trace row to exist, not only for the row count.

### 2026-12-08 - buildApp in unit tests logs a DB warning when no Postgres is running
- **Category:** Problem
- **Where:** `server/src/app.ts:110-115`, `server/test/prompt-log.test.ts:152`, CI workflow "server unit"
- **Evidence:** `buildApp` awaits `reapStaleRuns()` at boot; without a DB it logs warn "stale-run reaping failed (non-fatal)". The CI "server unit" job has no Postgres, so the test asserting exactly one warn line failed on main (eb535d2) and every branch since 77307f6, while passing locally where the dev DB on :5432 is up. Fixed in 7df8edb by counting only PROMPT_LOG_VERBOSE warnings.
- **Suggestion:** In unit tests that build the app, never assert on the total count of warn/error log lines; filter by message, or stub the reaper. Check a "passes locally" server test with the dev DB stopped before blaming CI.

### 2026-12-13 - The engine's project-context slot exists but no caller fills it
- **Category:** Contradiction
- **Where:** `reviewer-core/src/review/run.ts:78-79`, `reviewer-core/src/prompt.ts:256-259,279`, `server/src/modules/reviews/run-executor.ts:218-248,359`
- **Evidence:** `ReviewInput.specs` is wrapped as untrusted `## Project context` in `assemblePrompt`, but `runOneAgent` never passes `specs` and every trace stores `specs_read: []`; the slot has no budget, unlike skills (`prompt.ts:114-139`). Affects both reviewer-core and server.
- **Suggestion:** Do not assume project context reaches prompts today; `docs/specs/2026-12-13-project-context.md` adds the feed, a whole-document budget and per-document trace entries.

### 2026-12-13 - Repos store no sync time; resync answers 202 even when nothing was queued
- **Category:** Problem
- **Where:** `server/src/db/schema/repos.ts:5-20`, `server/src/modules/repo-intel/types.ts:42-46`, `server/src/modules/repo-intel/routes.ts:48-63`
- **Evidence:** The `repos` table has no last-sync or last-index timestamp; only repo-intel's per-repo index state carries `updatedAt`. `POST /repos/:id/resync` returns 202 even when the job could not be queued. Found while writing `docs/specs/2026-12-13-project-context.md` (D-15, FR-036, EC-14).
- **Suggestion:** A UI must detect resync completion by watching `GET /repos/:id/index-state` `updatedAt` with a timeout fallback; "most recently synced repo" needs a stored timestamp before anyone relies on it.

### 2026-12-13 - js-tiktoken encode is quadratic on unbroken runs and blocks the event loop
- **Category:** Problem
- **Where:** `server/src/adapters/tokenizer/index.ts`
- **Evidence:** Timed `count('a'.repeat(n))` on the old adapter: 5k = 1.2 s, 10k = 5 s, 20k = 21 s (synchronous). The adapter now encodes 200-char slices cut at token boundaries; 60k letters take about 1 s (`server/test/tokenizer.test.ts`).
- **Suggestion:** Count untrusted text only through `container.tokenizer`; never call `js-tiktoken` `encode` directly on it.

### 2026-12-13 - Follow-up: The engine's project-context slot exists but no caller fills it
- **Category:** Contradiction
- **Refers to:** "2026-12-13 - The engine's project-context slot exists but no caller fills it"
- **Update:** fixed
- **Evidence:** `run-executor.ts` (`loadProjectContext`) now passes attached documents as `specs` and stores `project_context` and `specs_read`; `resolveProjectDocs` budgets whole documents. Covered by `server/test/project-context-run.it.test.ts` (on feat/lab05-sdd).

### 2026-12-13 - Follow-up: Vendored @devdigest/shared copies have drifted between server and client
- **Category:** Contradiction
- **Refers to:** "2026-11-27 - Vendored @devdigest/shared copies have drifted between server and client"
- **Update:** still present
- **Evidence:** Project Context added the same `GitClient.listFiles` lines to both `vendor/shared/adapters.ts` (server :247, client :204) and left the older `adapters.ts` differences as they were (decision Q-3); only `contracts/project-context.ts` is a new file identical in both.

### 2026-12-13 - A "single LLM call" is not one request by default
- **Category:** Problem
- **Where:** `server/src/adapters/llm/openai.ts:90,96-130`, `server/src/adapters/llm/anthropic.ts:92,99`, `server/src/platform/resilience.ts:46-65`
- **Evidence:** `completeStructured` re-prompts up to `maxRetries` (default 2) on schema failure, and each request is also wrapped in `withRetry` (3 retries on 429/5xx/network). Found while specifying the onboarding tour.
- **Suggestion:** A feature that requires one call must disable schema repair explicitly and state whether transport retries are allowed.

### 2026-12-13 - `sync_to_folder` promises files that nothing writes
- **Category:** Contradiction
- **Where:** `server/src/vendor/shared/contracts/platform.ts:91`, `client/messages/en/settings.json:46`
- **Evidence:** The Settings copy says onboarding tours and digests are written to the repo folder; a grep of `server/src` and `client/src` finds only the contract and the seed reading `sync_to_folder`.
- **Suggestion:** Implement it or fix the copy.

### 2026-12-13 - Clone containment does not stop an in-repo symlink to another in-repo file
- **Category:** Problem
- **Where:** `server/src/platform/contained-read.ts` (`resolveContained`), used by `server/src/modules/onboarding/service.ts` (`readInputs`)
- **Evidence:** only the realpath's position under the clone root is checked, not its name; so a committed `README.md -> .env` or `package.json -> config/secrets.json` passes and is read, although the onboarding spec says `.env*` is never read (EC-24). Found by reading the code, not reproduced.
- **Suggestion:** where a filename allowlist is the guarantee, also require the file not to be a symlink (`lstat`) or re-check the resolved name.

### 2026-12-13 - Follow-up: Clone containment does not stop an in-repo symlink to another in-repo file
- **Category:** Problem
- **Refers to:** "2026-12-13 - Clone containment does not stop an in-repo symlink to another in-repo file"
- **Update:** fixed
- **Evidence:** `readContainedHead` now refuses any followed link (`server/src/platform/contained-read.ts:67`, test in `server/test/contained-read.test.ts`); `readContainedFile`, used by Project Context, is unchanged and still follows in-clone links.

### 2026-12-13 - Onboarding run-step grounding is stricter than spec §3 and FR-009
- **Category:** Contradiction
- **Where:** `server/src/modules/onboarding/helpers.ts:222-233`, `docs/specs/2026-12-13-onboarding-tour.md` (§3 Grounded step, FR-009)
- **Evidence:** The spec ignores any trailing `# comment` when grounding; the code also drops a grounded step whose comment has characters outside an allowlist (`# starts the app (port 3000)` is dropped), ends in a backslash or has unbalanced quotes (security fix).
- **Suggestion:** Amend §3 and FR-009 before the spec is set `implemented`; do not loosen the code to match the old text.

### 2026-12-13 - An allowlisted comment in a copied command is still not inert in zsh
- **Category:** Problem
- **Where:** `server/src/modules/onboarding/helpers.ts:163` (`SAFE_COMMENT`), copied by the tour's RunSteps component in `client/`
- **Evidence:** With `interactive_comments` off (macOS zsh default), the `#` and the words after it reach the command as arguments, so a comment holding a path such as `/Users` after a delete command becomes a target. From shell parsing rules in the security re-review, not executed.
- **Suggestion:** Only dropping comments closes it, which spec AC-6 forbids; needs a spec decision.

### 2026-12-13 - The default onboarding model spends the whole output budget on reasoning
- **Category:** Problem
- **Where:** `server/src/modules/onboarding/service.ts` (`maxTokens: OUTPUT_MAX_TOKENS`), `reviewer-core/src/llm/openrouter.ts` (`completeStructured`)
- **Evidence:** real run on 2026-12-13 with `deepseek/deepseek-v4-flash`: `finish_reason: length`, 3000 of 3000 completion tokens were `reasoning_tokens`, content empty, so generation answers 502 `invalid_output`. All stubbed tests passed.
- **Suggestion:** turn reasoning off (or cap it) for calls with a small `maxTokens`, and run one real generation before calling an LLM feature done.

### 2026-12-13 - Follow-up: The default onboarding model spends the whole output budget on reasoning
- **Category:** Problem
- **Refers to:** "2026-12-13 - The default onboarding model spends the whole output budget on reasoning"
- **Update:** fixed
- **Evidence:** the tour request now passes `reasoning: 'off'`; the same real run generated in 11 s with 1284 output tokens. Intent and conventions calls do not set it and were not checked on this model.

### 2026-12-14 - Opening a PR does not refresh its stored head SHA
- **Category:** Problem
- **Where:** `server/src/modules/pulls/routes.ts` (PR detail vs PR list sync)
- **Evidence:** reported by the brief spec analysis: `GET /pulls/:id` refreshes body, stats, files and commits from GitHub but not `pull_requests.head_sha`; only the list sync and polling write it.
- **Suggestion:** anything that decides staleness by head SHA should also save it on the detail refresh.

### 2026-12-14 - Follow-up: js-tiktoken encode is quadratic on unbroken runs and blocks the event loop
- **Category:** Problem
- **Refers to:** "2026-12-13 - js-tiktoken encode is quadratic on unbroken runs and blocks the event loop"
- **Update:** new evidence
- **Evidence:** with slicing the count is linear but still about 11 µs/char on letter runs, so fitting sections to a token cap by repeated counts took 5.2 s until `modules/brief/prompt.ts` made proportional guesses (0.9 s); a wall-clock test that passed alone at 1.4 s took 3.5 s in a parallel vitest run.

### 2026-12-14 - Follow-up: js-tiktoken encode is quadratic on unbroken runs and blocks the event loop
- **Category:** Problem
- **Refers to:** "2026-12-13 - js-tiktoken encode is quadratic on unbroken runs and blocks the event loop"
- **Update:** new evidence
- **Evidence:** the wall-clock bound at `server/test/onboarding-service.test.ts:402` (V-2, 1 s, fastest of 3) failed with 2065 ms in `pnpm exec vitest run --changed main` at load average 16, and passed alone (15/15). Measure CPU time, as `test/brief-prompt.test.ts` does, or raise the bound.

### 2026-12-14 - `intent.it.test.ts` "(f2)" can fail in the full integration lane and pass alone
- **Category:** Potential problem
- **Where:** `server/test/intent.it.test.ts`
- **Evidence:** `vitest run brief .it.test`: 144/145, the one failure was "(f2)"; `vitest run test/intent.it.test.ts` alone: 11/11. The intent and reviews modules were unchanged.
- **Suggestion:** Rerun the file alone before debugging; if it recurs, find the load-sensitive wait in that case.

### 2026-12-14 - The `intent.it` flake also hits case "(f)", not only "(f2)"
- **Category:** Potential problem
- **Where:** `server/test/intent.it.test.ts`
- **Evidence:** `vitest run .it.test`: 109/110 with "(f)" failing; the file alone passed 11/11 three times and the full lane then passed 110/110. The run followed the switch to `classifyLlmFailure`, which these results do not implicate.
- **Suggestion:** Treat both review-run cases as load-sensitive; capture the assertion message on the next failure.

### 2026-12-20 - TESTING.md says server/package.json is skip-worktree, but this checkout does not set the flag
- **Category:** Contradiction
- **Where:** `TESTING.md:91-94`, `server/package.json`
- **Evidence:** `git ls-files -v server/package.json` prints `H` (tracked normally), not `S`; the flag is per clone, so whether a new script such as `verify:l06` gets committed depends on the machine, while TESTING.md states it as a repo fact. The eval-pipeline spec writer took the doc at its word and warned the script could never be committed.
- **Suggestion:** Reword TESTING.md as "may be skip-worktree on some clones; check with `git ls-files -v`", and before committing a new server script confirm it appears in `git diff --cached`.

### 2026-12-20 - Template eval tables lose run history on case delete and orphan cases on agent delete
- **Category:** Potential problem
- **Where:** `server/src/db/migrations/0000_init.sql:120,129,376-377`
- **Evidence:** `eval_runs.case_id` references `eval_cases(id)` `ON DELETE cascade`, so deleting a case deletes every past run of it; `eval_cases.owner_id` (agent or skill id) has no foreign key, so deleting an agent leaves its cases behind. Found while specifying `specs/eval-pipeline.md`.
- **Suggestion:** Keep run history in a run-level record that copies the case snapshot instead of depending on the case row, and delete an owner's cases in the service (or add a cleanup) when an agent is removed.
