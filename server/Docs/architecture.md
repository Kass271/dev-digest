# server: architecture

Fastify 5 + Drizzle 0.45 over Postgres 16 (pgvector). Onion layering (`.claude/skills/onion-architecture`): **route → service → repository**, with adapters behind ports and one DI container. API contracts are in [`../README.md`](../README.md); gotchas are in `server/Insights.md`.

## Layout (`src/`)
| Path | Ring | Holds |
|---|---|---|
| `app.ts`, `server.ts` | composition | plugins (helmet, cors, rate-limit, SSE), the error handler, module registration |
| `platform/container.ts` | composition root | builds adapters, repositories and shared services; `ContainerOverrides` swaps in mocks for tests |
| `platform/*` | cross-cutting | `jobs` (background runs), `sse`, `errors` (`AppError`s), `config`, `price-book` (model → $/token), `trace-builder`, `contained-read` (safe file reads in a clone) |
| `adapters/<system>/` | infrastructure | `llm`, `github`, `git`, `astgrep`, `embedder`, `tokenizer`, `secrets`, `codeindex`, `depgraph`; `mocks.ts` for tests |
| `db/` | infrastructure | `schema/*`, `migrations/` (never edit an applied one), `seed*.ts` |
| `modules/<m>/` | feature | `routes.ts` (schema → service → return), `service.ts` (use cases, tenancy, transactions), `repository.ts` (all SQL), `helpers.ts` / `constants.ts` (pure rules) |
| `vendor/shared/` | contracts | Zod schemas + port interfaces. A copy also lives in `client/`: change both |

Modules: `repos`, `pulls`, `reviews`, `agents`, `repo-intel`, `settings`, `polling`, `workspace`, plus `_shared` (request context, common schemas). Some older modules (`pulls`, `settings`, `polling`, `workspace`) still query Drizzle from routes. That is recorded debt, so don't copy it.

## A review run, end to end
```mermaid
sequenceDiagram
  participant C as client
  participant R as reviews/routes
  participant S as ReviewService
  participant J as platform/jobs
  participant X as run-executor
  participant K as reviewer-core
  participant DB as Postgres
  C->>R: POST /pulls/:id/review (RunRequest)
  R->>S: runReview(workspaceId, prId, agents)
  S->>DB: insert agent_runs (status running)
  S->>J: enqueue one job per agent
  J->>X: execute(run)
  X->>X: load diff + agent + repo map, resolve model
  X->>K: reviewPullRequest(...)
  K-->>X: grounded review, tokens, costUsd
  X->>DB: reviews + findings + run_traces, agent_runs (done, cost_usd)
  X-->>C: SSE run events (trace drawer)
```

## Cost and the PR list
- Each run stores `agent_runs.cost_usd`: the price-book price × tokens, summed by reviewer-core, or `null` when unknown (a failed run, a model without a price). Spec: [`../Specs/run-cost.md`](../Specs/run-cost.md).
- `GET /repos/:id/pulls` adds a per-PR summary from `ReviewService.prListSummaries` in **3 queries per page**:
  - the latest review's score
  - its non-dismissed findings by severity, plus ≤ 10 previews
  - the **total cost of successful runs**, with an unknown-cost count

  Spec: [`../Specs/pr-list-findings.md`](../Specs/pr-list-findings.md).

## Tenancy
Every workspace-owned query filters by `workspaceId`, which comes from `getContext(req)`. Services check that each referenced id (repo, PR, run, agent) belongs to the workspace before acting. No automatic guard exists, so new repository methods must take `workspaceId`.

## Testing
- `pnpm test` runs vitest.
- `*.it.test.ts` files use Testcontainers Postgres (needs Docker) and apply all migrations.
- The LLM, GitHub and git are mocked through `ContainerOverrides` (`adapters/mocks.ts`).
- Strategy: [`../../TESTING.md`](../../TESTING.md).
