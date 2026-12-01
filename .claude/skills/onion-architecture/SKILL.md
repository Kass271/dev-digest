---
name: onion-architecture
description: Onion Architecture for the DevDigest backend (Fastify + Drizzle + Postgres + Zod + DI container + adapters + reviewer-core). Use this skill whenever you add or change a server module, endpoint, route, service, repository, adapter, job handler or reviewer-core API; when deciding where backend logic, DB queries, validation, transactions, external API calls (GitHub, git, LLM) or business rules belong; when reviewing backend code or a backend PR for layering and dependency direction; or when refactoring a route that does too much. Also use it for "where should this logic go", "service vs repository", "dependency direction", "ports and adapters", "clean / hexagonal / onion architecture" and "DI / container" questions, even if the user never says "architecture". For Fastify API details, Drizzle query syntax or schema design, use fastify-best-practices, drizzle-orm-patterns or postgresql-table-design instead.
---

# Onion Architecture (DevDigest backend)

One rule drives everything here: **source-code dependencies point inward**. The review domain sits at the centre. HTTP, Postgres, GitHub, git and LLM vendors are outer details that plug in through interfaces. When the rule holds, the core can be tested without a DB or network, and you can swap a vendor by touching one adapter.

Severity tags:
- **CRITICAL**: breaks the dependency rule or tenancy. Expensive to unwind and often a bug.
- **HIGH**: puts logic in the wrong ring, so it gets duplicated, can't be tested, or drifts.
- **MEDIUM**: consistency and clarity.

Follow the existing shape of the code (§13). Don't build a parallel folder tree. New code follows these rules; existing violations get flagged (and recorded with `engineering-insights`), not rewritten as a side effect of an unrelated task.

---

## §1 The dependency rule (CRITICAL)

- Inner rings never import outer rings: no `fastify`, `drizzle-orm`, `../../db/schema`, `adapters/*`, `process.env` or vendor SDKs in domain or application code.
- Inner rings *define* the interfaces (ports) they need. Outer rings *implement* them.
- Outer rings may call any inner ring directly. Route handlers may use domain helpers and shared contracts without going through a service. **Data access is the exception: it always goes route → service → repository.**
- Rows, SDK objects and HTTP requests stop at the boundary of their ring. Only plain contract types cross it.

## §2 Rings mapped to DevDigest

| Ring | What | Lives in | May import |
|---|---|---|---|
| 1 Domain model | contract types, pure rules | `@devdigest/shared` contracts, `reviewer-core/src`, `modules/<m>/helpers.ts`, `constants.ts`, `status.ts` | ring 1 only |
| 2 Domain services / ports | interfaces for the outside world, pure policies | `vendor/shared/adapters.ts` (`GitHubClient`, `LLMProvider`, `GitClient`…), repository interfaces, `reviewer-core` grounding/scoring | ring 1 |
| 3 Application | use cases, orchestration, transactions, tenancy | `modules/<m>/service.ts`, `reviews/run-executor.ts`, job handlers | rings 1–2; concrete repos/adapters only as injected deps |
| 4 Infrastructure | Drizzle repositories, DB, vendor adapters | `modules/<m>/repository.ts`, `reviews/repository/*.repo.ts`, `db/*`, `adapters/*` | everything inward; implements ring-2 ports |
| 4 Presentation | HTTP transport | `modules/<m>/routes.ts`, `_shared/schemas.ts` | ring 3 services, rings 1–2 types; **never** `container.db` or `t.*` |
| Composition root | wiring | `platform/container.ts`, `app.ts`, `modules/index.ts` | everything. It is the only place that chooses implementations. |

`platform/*` holds cross-cutting infrastructure (jobs, SSE bus, errors, config). Application code may use it through the container.

## §3 Domain ring (HIGH)

- Pure functions over contract types: status derivation, scoring, URL validation, config diffing (`pulls/status.ts`, `agents/helpers.ts isConfigChange`, `repos/helpers.ts`). No I/O, no clock or randomness unless passed in.
- Type them with **contract types** (`@devdigest/shared`, `z.infer`), not `typeof t.x.$inferSelect`. A helper typed with a Drizzle row belongs to the repository (it's a mapper), not the domain.
- Business rules live here or in the service, never in a route or a repository. If a rule appears twice (two upsert copies, two verdict maps), extract it once into the domain.
- Unit-test with plain inputs. No mocks needed is the signal that the code really is domain.

## §4 Ports and adapters (CRITICAL)

- Each external system has a port interface in the shared contracts (`GitHubClient`, `GitClient`, `LLMProvider`, `Embedder`, `CodeIndex`, `SecretsProvider`, `AuthProvider`, `DepGraph`, `Tokenizer`) and one or more adapters in `src/adapters/<system>/`.
- Adapters translate vendor payloads into contract DTOs and vendor errors into `ExternalServiceError`/`ConfigError`. **No Octokit, OpenAI or Anthropic types leave the adapter.**
- Keep ports narrow and shaped by the consumer: if the core only needs `completeStructured`, depend on that, not on a fat interface whose other methods throw (interface segregation).
- Adapters never import from `modules/*`. Module constants an adapter needs move to the adapter or the shared contracts.
- New external dependency → port first, adapter second, wire in `container.ts`, mock in `adapters/mocks.ts`.

## §5 Application ring: services (HIGH)

- One service method per use case (`add`, `refresh`, `startReview`, `syncRepo`). It loads through repositories and ports, calls domain functions, persists, and returns contract types.
- **Tenancy is enforced here**: every use case takes `workspaceId` and passes it to every repository call. It verifies ownership of every referenced id (repo, PR, run, skill) before acting on it. No automatic guard exists. **(CRITICAL)**
- **Transactions are owned here.** When a use case writes more than one row or table, wrap it in `db.transaction(async (tx) => …)` and pass `tx` to the repository methods. **(HIGH)**
- No HTTP concepts: no `req`, `reply`, status codes or Fastify types. Throw `AppError` subclasses from `platform/errors`; presentation maps them.
- Orchestration across modules goes through the other module's **service or facade** (`container.repoIntel`), never its repository or constants.
- Background jobs: the handler is a service method, and failure state goes to the `jobs` row. A rejected job promise must never escape unhandled.

## §6 Infrastructure ring: Drizzle repositories (HIGH)

- **All SQL lives in repositories.** One repository per aggregate (`reviews/repository/{review,run,…}.repo.ts` is the model to copy).
- Every query on a workspace-owned table filters by `workspaceId` (or joins to a table that does). **(CRITICAL)**
- Return contract or domain types. `$inferSelect` rows stay inside the repository file; mapping functions (row → DTO) live next to the queries.
- No business decisions: whether to bump a version or fall back for old traces is the service's call. The repository does the atomic write (`set({ version: sql\`version + 1\` })…returning()`).
- Methods accept an optional `tx` so services can compose them in a transaction.
- Batch where possible (multi-row `insert().values([...]).onConflictDoUpdate`). Join instead of N+1. Validate JSONB on read with the contract schema (`safeParse`), not `as`.

## §7 Presentation ring: Fastify routes (HIGH)

- A handler is `getContext` → call one service method → return. Typical size: 3–8 lines.
- Validation is declared, not coded: `schema: { params, querystring, body, response }` with the shared Zod contracts. Don't `parse()` in handlers. Declare **response** schemas so extra fields can't leak.
- No `container.db`, no `import * as t from '../../db/schema'`, no loops over GitHub data, no fallbacks/business branching in routes.
- Errors: throw `AppError`s. The central error handler maps them. 5xx responses carry a generic message, and details go to the log only.
- Encapsulation: a module's routes are one Fastify plugin registered from `modules/index.ts`. Share cross-cutting things via the container or `fastify-plugin`, not by importing another module's routes.

## §8 Composition root and DI (HIGH)

- `platform/container.ts` is the only place that instantiates adapters, repositories and shared services. Tests swap implementations through `ContainerOverrides` (mocks in `adapters/mocks.ts`).
- **New code** injects narrow dependencies (`new PullsService({ pulls: pullsRepo, github })` built in the container), not the whole `Container`. Existing services that take `Container` are tolerated. Don't widen that pattern, and don't `new` a second instance of something the container already holds (`container.repoIntel`).
- No DI framework needed. Don't add Inversify/Awilix without a decision.
- No module-level singletons that read `process.env`. Config comes from `container.config`.

## §9 reviewer-core is the innermost core (CRITICAL)

- Pure: no DB, network, filesystem or `process.env`. The LLM comes only through the injected port. Vendor-specific code (an OpenRouter/OpenAI client, a vendor's zod-to-JSON-schema helper) belongs in `server/src/adapters/llm/`, not in the core.
- The core owns its ports and contracts. The server depends on the core, never the reverse.
- The server imports only the public API (`@devdigest/reviewer-core`, i.e. `src/index.ts`). No deep imports. To use something internal, export it deliberately.
- The grounding gate and the score (and ideally the verdict) are derived by the core from surviving findings, never trusted from the model. The server doesn't re-implement them.
- Everything model-controlled is untrusted input: bound numeric ranges in the schema, and wrap every author-controlled string (`wrapUntrusted`).

## §10 Cross-module rules (HIGH)

- A module exposes its service (or facade). Other modules import that, or receive it via the container.
- Never import another module's `repository.ts`, `constants.ts` or `helpers.ts`. Shared rules move to `@devdigest/shared` or `modules/_shared/`.
- Duplicated flows (the PR upsert in `pulls` and `polling`) become one service method that both call.

## §11 Testing per ring (MEDIUM)

| Ring | Test | Tooling |
|---|---|---|
| Domain / reviewer-core | pure unit tests, no mocks | vitest |
| Application | service tests with mocked ports/repos via `ContainerOverrides` | vitest |
| Infrastructure | repository tests against real Postgres | `*.it.test.ts` (testcontainers) |
| Presentation | route tests via `app.inject()` with mocked services/adapters | vitest |

If an application test needs a real DB, the service is doing repository work.

## §12 Enforcement

A layering review adds to a normal correctness pass; it doesn't replace it. Before judging architecture, confirm the change compiles: imports exist, identifiers are defined, types line up. Then confirm it behaves the same across the endpoints that share its data, for example one route returning the derived review status while another returns the raw GitHub status. A clean-looking ring split can still hide a tenancy hole one level down, such as a join or a follow-up lookup without `workspaceId`, so read every query, not just the first.

When writing or reviewing backend code, check:
- [ ] No `drizzle-orm`/`db/schema` import in `routes.ts`, `service.ts` (except a `Db`/`tx` type), `helpers.ts` or reviewer-core
- [ ] No `fastify` import outside `routes.ts`, `app.ts`, `_shared/`
- [ ] No vendor SDK import outside `adapters/` (and not in reviewer-core)
- [ ] Every repository query is workspace-scoped, and every referenced id is ownership-checked in the service
- [ ] Multi-write use cases run in one transaction
- [ ] Routes declare body/params/response schemas and contain no business branching
- [ ] No cross-module internal imports, and nothing `new`ed that the container already provides

When you **plan a layering refactor**, the guardrail is part of the plan's main sequence, not an optional extra. Add the dependency-cruiser rule (or an architecture test) for the ring you just fixed in the same PR that fixes it, so the violation can't come back. Every repository method in the plan's signatures lists `workspaceId` (or says why the table isn't workspace-owned).

Automate later (proposed, not installed) with dependency-cruiser `forbidden` rules, e.g. `modules/[^/]+/routes.ts` → `db/schema`; `modules/[^/]+/(helpers|constants).ts` → `drizzle-orm|fastify|adapters`; `adapters/` → `modules/`; `reviewer-core/src` → `openai|node:fs|server/`; `modules/([^/]+)/` → `modules/(?!$1|_shared)[^/]+/(repository|constants|helpers)`.

## §13 DevDigest map

```
server/src/
├── app.ts                     # composition: plugins, error handler, module registration
├── platform/container.ts      # composition root (DI) + ContainerOverrides
├── platform/{errors,jobs,sse,config}.ts   # cross-cutting infrastructure
├── adapters/<system>/         # ring 4: implements ports from vendor/shared/adapters.ts
├── db/{schema,client,migrations}         # ring 4: persistence
├── vendor/shared/             # rings 1–2: contracts (Zod) + port interfaces (also in client/)
└── modules/<m>/
    ├── routes.ts              # presentation: schema → service → return
    ├── service.ts             # application: use cases, tenancy, transactions
    ├── repository.ts          # infrastructure: all SQL for the module
    └── helpers.ts constants.ts  # domain: pure rules, typed with contracts
reviewer-core/src/             # innermost core: review pipeline, grounding, scoring (pure)
```

Reference module: `modules/repos/`, which has a thin route, a service, a repository and pure helpers. Known gaps (see `server/Insights.md`): `pulls`, `settings`, `polling` and `workspace` query Drizzle from routes; helpers typed with `$inferSelect`; no transactions.

---

Good/bad code for each section → [examples.md](examples.md). Sources and rationale → [references.md](references.md).
