# Intent Layer — backend specification & implementation plan

Status: IMPLEMENTED · UI part: [client/Specs/intent-layer.md](../../client/Specs/intent-layer.md)

## 1. Goal

Derive the intent of a PR cheaply (one small structured LLM call per PR), ground it in the PR
description, same-repo linked issues and same-repo plan/spec docs, and feed it to every review
agent as an untrusted `## PR intent` prompt section. Intent never suppresses, drops or
downgrades a finding.

## 2. Definitions

| Term | Meaning |
|------|---------|
| **Intent** | Machine-derived summary of the PR's stated purpose: summary, type, in/out of scope, acceptance points, evidence. |
| **Evidence tier** | `direct` (title, description, issue), `linked_doc` (same-repo doc), `inferred` (branch, commits, files), `none`. |
| **Confidence** | Computed in code from evidence tiers. Never taken from the model. |
| **Unresolved ref** | A reference seen but never fetched (external URL, ticket key, cross-repo ref, failed or over-limit fetch). |
| **input_hash** | sha256(`INTENT_PROMPT_VERSION` + provider + model + canonical JSON of the normalized inputs). Cache key. |
| **Stale** | Stored `head_sha` differs from the PR's current head. |

## 3. Current state (verified)

- `pr_intent` table exists (`db/schema/reviews.ts`) with `intent`, `in_scope`, `out_of_scope` only; no writer or reader is used.
- `PrIntentRecord` in `contracts/review-api.ts` is unused; `Intent` in `contracts/brief.ts` is used by `PrBrief` and stays unchanged.
- `review_intent` feature model exists in the registry (`contracts/platform.ts`) but no feature reads it.
- `pull_requests.body` is NULL until the PR is opened in detail; the executor passes `pull.body` as `prDescription`.

## 4. Requirements

**Functional**
- F1 Each review run (`POST /pulls/:id/review`) runs one "Deriving PR intent" step per PR, after the diff loads and before any agent. Result reaches every agent as `## PR intent` wrapped by `wrapUntrusted('pr-intent', …)`. No intent → prompt byte-identical to today.
- F2 Model = `getFeatureModelOverride(...) ?? defaultFeatureModel('review_intent')`; registry default `openrouter` / `deepseek/deepseek-v4-flash` in all three copies.
- F3 Derivation never fails a review (no key, timeout, GitHub/LLM error, schema failure); Live Log and trace say why.
- F4 Confidence from per-claim tiers, capped by source kind; unknown `source_ref` claims dropped; no description and no issue/doc → cap 0.40 (level ≤ low).
- F5 Same-repo docs fetched via the authenticated contents API at the PR head SHA (≤3 docs, ≤100 KB raw, ≤12,000 chars). External URLs, ticket keys, cross-repo refs are never fetched.
- F6 Cache per PR by `input_hash`; unchanged inputs → no LLM call, log `cache: hit`. `POST /pulls/:id/intent {force:true}` always re-derives.
- F7 `GET /pulls/:id/intent` → `{intent, stale}`, workspace-scoped (foreign → 404). `POST` (re)derives, rate-limited (5/min).
- F8 Review prompt has scope rules (`INTENT_GUARD`). Findings outside intent are still reported; model may set `outside_intent: true`. Severity/score/verdict unaffected. No intent → engine sets `outside_intent` null.
- F9 Intent tokens and cost stored on `pr_intent`; never added to `agent_runs.cost_usd`.
- F10 UI: see client spec.
- F11 NULL body in DB → derivation fetches PR detail, stores the body, review gets it as `prDescription`.
- F12 Pino output contains no PR body, issue body, doc content, summary/scope text, or full external URLs.

**Non-functional**
- N1 Schema change only via `schema.ts` + `pnpm db:generate` → migration 0012. Never edit applied migrations.
- N2 Contracts in both vendored copies.
- N3 New trace/finding fields are `nullish` → old traces and rows parse.
- N4 LLM schema: enums ok; no min/max/length; all fields required; ranges checked in code.
- N5 Regexes on author text are linear (adversarial timing tests).

## 5. Design

### Data sources

| # | Source | How obtained | Caps | Tier · source id |
|---|---|---|---|---|
| 1 | PR title | `getPullRequest`, fallback DB | 300 chars | `direct` · `pr-title` |
| 2 | PR description | same; persisted to `pull_requests.body` | 8,000 chars; "missing" = empty after stripping HTML comments (`indexOf` loop) | `direct` · `pr-description` |
| 3 | Linked issues (same repo) | `#N`, `<owner>/<repo>#N`, `github.com/<owner>/<repo>/issues/N` → `getIssue` | ≤3, body ≤4,000 chars | `direct` · `issue#N` |
| 4 | Linked docs (same repo) | relative paths, `github.com/<owner>/<repo>/blob/<any>/<path>` → `getFileContent(repo, path, headSha)` | ≤3; `.md .mdx .markdown .txt .rst .adoc`; no `..`/absolute/`~`; ≤100 KB raw; ≤12,000 chars | `linked_doc` · `doc:<path>` |
| 5 | Branch | pull row | 200 chars | `inferred` · `branch` |
| 6 | Commit messages | detail, fallback `pr_commits` | ≤30, first line ≤200 | `inferred` · `commits` |
| 7 | Changed files | diff files / `pr_files` | ≤200 paths + counts, no patches | `inferred` · `files` |
| — | External URLs, ticket keys, cross-repo, failed fetches | parsed only | URL as scheme+host+path, ≤200 chars; ≤10 refs | `unresolved_refs` |

Unresolved kinds: `external_url`, `ticket_key`, `cross_repo`, `issue_unavailable`, `doc_unavailable`, `doc_too_large`, `over_limit`.
Total intent prompt input ≤ ~40,000 chars. No GitHub token → sources 3 and 4 skipped and recorded unresolved.

### Confidence formula

- Effective tier of a claim = min(model tier, tier of the cited source kind). Unknown `source_ref` → dropped.
- Weights: direct 1.0, linked_doc 0.8, inferred 0.35, none 0. Base = mean of the three highest weights.
- Caps: 0.40 with no description and no issue/doc; 0.60 when description < 40 chars and no issue/doc; 0.30 when summary empty or type `unknown`.
- Each unresolved ref subtracts 0.05, up to 0.15 total.
- Level: ≥0.75 high, ≥0.45 medium, >0 low, 0 none.

### Cache key

`input_hash` = sha256(`INTENT_PROMPT_VERSION`, provider, model, canonical JSON (sorted keys) of normalized inputs). One row per PR (`pr_intent.pr_id`). Invalidated by any change to title, body, commits, files, issue content, doc content, Settings model, prompt version. `force:true` skips lookup.

### Execution flow

```mermaid
sequenceDiagram
  autonumber
  participant EX as ReviewRunExecutor
  participant IS as IntentService
  participant GH as GitHubClient
  participant DB as Postgres
  participant LLM as LLM (review_intent model)
  participant RC as reviewer-core
  EX->>EX: "Loading PR diff" (fatal)
  EX->>IS: "Deriving PR intent" forReview() (non-fatal, 30s)
  IS->>GH: getPullRequest (fallback: DB rows)
  IS->>DB: update pull_requests.body if changed
  IS->>GH: getIssue x<=3, getFileContent(path, headSha) x<=3
  IS->>IS: normalize -> input_hash
  IS->>DB: get pr_intent
  alt hash matches
    IS-->>EX: cached record
  else miss or force
    IS->>LLM: completeStructured(IntentDerivation)
    IS->>IS: finalizeIntent (tiers, confidence)
    IS->>DB: upsert pr_intent
    IS-->>EX: record
  end
  EX->>RC: reviewPullRequest({..., intent})
```

### DB (migration 0012, generated)

`pr_intent` adds: `type`, `acceptance`, `evidence`, `sources`, `unresolved_refs`, `confidence`, `confidence_level`, `input_hash`, `head_sha`, `provider`, `model`, `tokens_in`, `tokens_out`, `cost_usd`, `derived_at`. `findings.outside_intent boolean` nullable. No new index (PK `pr_id` is the upsert target).

### Contracts (both copies)

New `contracts/intent.ts`: `IntentType`, `EvidenceTier`, `ConfidenceLevel`, `IntentEvidence`, `IntentSource`, `UnresolvedRef`, `IntentDerivation` (LLM schema), `PrIntentRecord` (= `Intent.extend`), `PrIntentResponse`, `IntentDeriveRequest`, `IntentTraceSnapshot`. `PromptAssembly.intent`, `RunTrace.intent`, `Finding.outside_intent` are `nullish`. `GitHubClient.getFileContent(repo, path, ref): Promise<RepoFile | null>`.

### Routes

- `GET /pulls/:id/intent` → `PrIntentResponse`; 404 outside the workspace.
- `POST /pulls/:id/intent` body `IntentDeriveRequest` → `PrIntentResponse`; rate limit 5/min. Errors via `AppError` (`ConfigError`, `ExternalServiceError`).

### reviewer-core

`PromptIntent` owned by the core. `renderIntent` (cap 2,000 chars) pushed after `## PR description` wrapped in `wrapUntrusted('pr-intent', …)`. `INTENT_GUARD` appended to the system prompt only when intent renders. Without intent, `outside_intent` is nulled after grounding. Event `intent.attached`.

### Logging

- `step('Deriving PR intent', …, {kind:'tool'})`, then `result` "PR intent: <type>, confidence <level> (<0.00>), <cached|derived> via <provider>/<model>, <n> source(s), <m> unresolved ref(s)" with `{event:'intent.ready', cache, provider, model, confidence, level, source_ids, unresolved_kinds, tokens_in, tokens_out, cost_usd, latency_ms}`.
- Failure: `info` "PR intent unavailable — reviewing without it (<reason>)" with `{event:'intent.failed', reason: no_key|timeout|github_error|llm_error|schema_error}`.
- Route (logged by `IntentService.deriveForPull` through the request logger the route passes in): `info({prId, cache, provider, model, level, sources, unresolved, latencyMs, costUsd}, 'intent: derived')`.
- Never log bodies, doc contents, summary/scope text, full external URLs, keys. `RunLogger.event` mirrors `data` to pino: ids and counts only.

### Critical findings outside intent

Always reported at true severity. `outside_intent` is a label only; never used by grounding, score, verdict or blocker gating.

## 6. Implementation plan

S1 specs · S2 contracts + registry default · S3 schema + 0012 · S4 GitHub `getFileContent` · S5 pure domain (refs, confidence, hash, prompt) · S6 repository, service, container · S7 reviewer-core · S8 executor · S9 routes + integration tests · S10–S12 client · S13 docs.
(S7 precedes S8 because the executor passes `intent` to `reviewPullRequest` and reviewer-core is imported as source.)

## 7. Tests

| Kind | File | Covers |
|------|------|--------|
| unit | `test/contracts.test.ts` | new schemas, nullish trace/finding fields |
| unit | `test/github-contents.test.ts` | `toRepoFile` decode/size/binary guards |
| unit | `test/intent-helpers.test.ts` | ref shapes, confidence table, hash stability, adversarial timing |
| unit | `test/intent-service.test.ts` | cache hit/force, body persisted, external URL never fetched, doc at head SHA, failure non-fatal |
| unit | `reviewer-core/test/{prompt,run}.test.ts` | section omitted/wrapped/capped, guard, outside_intent survives with same severity/score |
| integration | `test/intent.it.test.ts` | Settings override model, cache, low-confidence cap, link handling, 404 foreign workspace, review trace, persisted label |

## 8. Out of scope

Jira/Linear/Notion or any non-GitHub fetch; new LLM providers; GraphQL `closingIssuesReferences`; Project Context docs as a source; intent cost in the PR-list total; links inside issue bodies; auto-derive on page view; e2e; CI runner path.

## 9. Decisions

- Reuse `pr_intent` and `Intent`; `PrIntentRecord` moves to `contracts/intent.ts`; unused `upsertIntent`/`getIntent` move into `modules/intent/repository.ts`.
- Docs are always fetched at the PR head SHA; the `blob/` URL's own ref is ignored.
- Label named `outside_intent` (not `out_of_scope`) to avoid clashing with the intent's `out_of_scope` list.
- Default model `openrouter` / `deepseek/deepseek-v4-flash`; `skipped (no_key)` without a key is acceptable.
- Intent cost is per PR on `pr_intent`, not in run cost.
- Ships as one PR on `feat/dev-agents`.

## 10. Deviations from this spec (as implemented)

- `IntentService.forReview(workspaceId, prId, diffFiles, log)` — the service loads pull/repo itself (`loadPullContext`); the executor passes only ids and the diff's file list. Returns `{snapshot, record, prBody}` and never throws.
- `IntentRepository.get` returns `{headSha, stored} | undefined` (undefined → 404); added `setHeadSha` (a cache hit refreshes `head_sha` so `stale` clears). An `IntentStore` interface lets unit tests inject a fake.
- `IntentError extends ExternalServiceError` carries `reason`. `ConfigError` → `no_key` → trace status `skipped`; everything else → `failed`. `github_error` is declared but never emitted: GitHub failures degrade to DB values or unresolved refs.
- Ref extraction: a `blob/` URL on the PR's own head branch resolves even when the branch contains `/` (`blob/feature/x/docs/p.md` with branch `feature/x` → `docs/p.md`); any other ref is assumed to be ONE path segment (`helpers.ts` `blobPath`); `..` paths are dropped silently (not recorded).
- `POST /pulls/:id/intent` body is `IntentDeriveRequest.nullish()` (Fastify hands an empty body as `null`); the route `GET/POST` handlers call `container.intent` directly (no separate route-level service).
- The executor checks `runBus.isCancelled(runId)` at the start of each run (after the shared intent step) rather than once after it, because cancel is per run.
- Existing review integration tests (`reviews`, `cost`, `skills`) inject `llm.openrouter` via `test/helpers/intent.ts` so a `.env` key can never cause a real intent call.
- `schema/reviews.ts` uses `import type` from `@devdigest/shared` (first db/schema file to do so).
- Integration test file: 11 cases incl. migration-0012 column check, AC11 body persistence, run-cost exclusion, cache hit on a second review run.
