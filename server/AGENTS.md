# server (@devdigest/api)

## Rules (not obvious from code)
- Multi-tenancy: repository methods take `workspaceId` and filter explicitly — there is no automatic guard.
- DI: `src/platform/container.ts`; tests inject mocks via `ContainerOverrides` (mocks in `src/adapters/mocks.ts`).
- repo-intel is reached only via `container.repoIntel`.
- New feature = `src/modules/<name>/routes.ts` + one entry in `src/modules/index.ts`.
- Route validation = Zod schema on the route (422 automatically); don't `parse()` in handlers.
- Schema change → `pnpm db:generate` → new migration. Never edit an applied one (silently skipped on existing DBs).
- `*.it.test.ts` run against real Postgres (testcontainers, needs Docker); all other tests are hermetic.

## Read when
- Commands, API map, DI flow → [README.md](README.md)
- Layering (route / service / repository / adapter, where logic goes, DI, tenancy, transactions) → [onion-architecture skill](../.claude/skills/onion-architecture/SKILL.md)
- Indexer internals → [src/modules/repo-intel/README.md](src/modules/repo-intel/README.md)
- Deep-dives → [Docs/](Docs/) · feature specs → [Specs/](Specs/) · lessons → [Insights.md](Insights.md)
- Project-wide rules → [root AGENTS.md](../AGENTS.md)
