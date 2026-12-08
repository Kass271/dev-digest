# DevDigest
Local-first AI PR reviewer: import a PR → agents review the diff → grounded findings.

## Stack
Node ≥22 · TypeScript 5.x · Fastify 5 · Drizzle 0.45 + Postgres 16 (pgvector, Docker) ·
Next.js 15 / React 19 / TanStack Query 5 · Zod 3 · Vitest 2 · LLM: OpenAI / Anthropic / OpenRouter

## Commands
- Full stack: `./scripts/dev.sh` (Postgres + migrate + seed + API :3001 + web :3000)
- server / client: `pnpm test` · `pnpm typecheck` (pnpm)
- reviewer-core / e2e / mcp: `npm test` · `npm run typecheck` (npm, NOT pnpm — own package-lock)
- MCP server: `cd mcp && npm ci` (builds `dist/`); registered for Claude Code in `.mcp.json`
- DB: `cd server && pnpm db:migrate` (not run on boot) · `pnpm db:generate`

## Map
- `server/` API + DB + repo-intel indexer — [AGENTS.md](server/AGENTS.md)
- `client/` Next.js studio — [AGENTS.md](client/AGENTS.md)
- `reviewer-core/` pure review engine, imported by server as TS source — [AGENTS.md](reviewer-core/AGENTS.md)
- `e2e/` deterministic browser flows — [AGENTS.md](e2e/AGENTS.md)
- `mcp/` devdigest-mcp: stdio MCP server, thin client over the REST API — [AGENTS.md](mcp/AGENTS.md)

No monorepo workspace: each package has its own lockfile; sharing is via tsconfig path aliases.

## Rules (cross-module)
- `@devdigest/shared` exists twice: `server/src/vendor/shared` and `client/src/vendor/shared` — change both.
- Do not touch applied files in `server/src/db/migrations/` — add a new migration instead.
- Never `docker compose down -v` — it deletes the dev DB volume.

## Read when
- Review pipeline architecture → [reviewer-core/README.md](reviewer-core/README.md)
- Route / API contracts → [server/README.md](server/README.md)
- UI route map → [client/README.md](client/README.md)
- Test strategy & CI → [TESTING.md](TESTING.md)
- Agent system prompts → [docs/agent-prompts/](docs/agent-prompts/README.md)
- Skills → [.claude/skills/](.claude/skills/README.md)
- Module lessons / gotchas → `<module>/Insights.md` — read before working in a module;
  record new ones with the `engineering-insights` skill.
