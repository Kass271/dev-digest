# mcp (@devdigest/mcp)

## Rules (not obvious from code)
- npm, NOT pnpm (own `package-lock.json`). `npm ci` also builds `dist/` via `prepare` — `.mcp.json` runs `mcp/dist/index.js`.
- stdout is the MCP protocol: never `console.log` / `process.stdout.write` in `src/` (enforced by `test/unit/no-stdout.test.ts`). Log with `src/log.ts` (stderr, redacted).
- Thin client: no DB, no LLM keys, never import `../server`, `../client`, `../reviewer-core` or `@devdigest/shared`. Network I/O only in `src/api/client.ts`.
- Onion layering (enforced by `test/unit/layering.test.ts`): `domain/` owns the read models (`model.ts`), the outbound port (`ports.ts`), its constants (`constants.ts`, re-exported by `config.ts`) and text hygiene (`text.ts`, also used by `errors.ts`); `api/client.ts` implements the port; `domain/` imports only itself and `errors.ts` — never `config.ts`, `api/`, `tools/`, the SDK or Zod.
- Zod **4** here (required by `@modelcontextprotocol/server` 2.4.0, pinned exact) — the rest of the repo is Zod 3.
- `src/api/schemas.ts` is a field ALLOWLIST (strip): add a field only if a tool returns it; each schema names its source contract file:line.
- Every error text comes from the catalog in `src/errors.ts` (10 codes, each names the next step). Handlers go through `execute()` and never throw — the SDK would forward a thrown message verbatim.
- Never forward API error bodies or `agent_runs.error`; never return system prompts, suggestions or convention snippets.
- Inputs stay flat scalars; put the "what to do next" hint in each field's Zod error message (the SDK prints it).
- Only `DEVDIGEST_API_URL` and `DEVDIGEST_MCP_RUN_WAIT_SECONDS` are read, in `src/index.ts` → `loadConfig()`.
- Size budgets are tests: description ≤ 300, instructions ≤ 1,200, model-visible tool defs ≤ 5,000, `tools/list` ≤ 10,000 chars.
- Run times: use wall time (`ran_at` → done), not `duration_ms` (excludes the server's intent step).

## Read when
- Tools, config, errors, tests → [README.md](README.md)
- Design, decisions, acceptance criteria → [Specs/devdigest-mcp-development-plan.md](Specs/devdigest-mcp-development-plan.md)
- Lessons → [Insights.md](Insights.md) · project-wide rules → [root AGENTS.md](../AGENTS.md)
