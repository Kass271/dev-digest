# Testing & CI strategy

DevDigest is five independent packages (no workspace), so testing is organised
as **one suite per package**, each with its own CI workflow, runner, and path
filter. A package's suite runs only when that package (or a package it depends
on at type-check time) changes.

## Philosophy — typological, not exhaustive

We do **not** chase line coverage. Each suite covers the *kinds* of things that
can break in that layer — one happy path plus the edge that actually matters per
workflow — and deliberately skips the rest. Concretely:

- **Test behaviour at the seams**, not implementation details. Routes, adapters,
  contracts, the review pipeline, the rendered component.
- **Mock the outside world.** LLMs, GitHub, and git are stubbed via
  `server/src/adapters/mocks.ts` so unit tests are hermetic and key-free.
- **One real integration per data-backed workflow**, against a real Postgres —
  not a mock DB — because the bugs there live in SQL, migrations, and wiring.
- **A few end-to-end browser flows** over the *main* user journeys, on seeded
  data, with no LLM in the loop.

If a test wouldn't catch a class of regression we care about, we don't write it.

## Suite map

| Suite | Package | Kind | Runner | Workflow | Docker? |
|-------|---------|------|--------|----------|---------|
| client | `client/` | component / unit (jsdom) | vitest | `client.yml` | no |
| server-unit | `server/` | unit (hermetic) | vitest | `server-unit.yml` | no |
| server-integration | `server/` | integration (real Postgres) | vitest | `server-integration.yml` | **yes** |
| reviewer-core | `reviewer-core/` | unit (engine) | vitest | `reviewer-core.yml` | no |
| e2e web | `e2e/` | browser e2e (deterministic) | agent-browser + `run.ts` | `e2e-web.yml` | yes (stack) |
| mcp | `mcp/` | unit + MCP contract (in-memory + stdio) | vitest | `mcp.yml` | no |

## What each suite covers

**client** — components render and react to interaction (React Testing Library
+ jsdom). `fetch` is mocked; no API, DB, or browser. Covers the PR-review
surface (list, diff, findings, run controls) and the agent editor.

**server-unit** — the DB-free majority: adapters, prompt assembly, grounding,
repo-intel ranking & indexing, pricing, route smoke. The `typecheck` job also
runs on Windows, which doubles as the `@ast-grep/napi` prebuilt gate (install
fails there if the win32 prebuilt is missing).

**server-integration** — the `*.it.test.ts` files. Each starts a real Postgres
(pgvector) via testcontainers, builds the Fastify app, migrates + seeds, and
drives routes end-to-end: reviews + run lifecycle (incl. grounding), agents CRUD,
repo-intel symbol clamping, pulls comments, settings models. They self-skip when
Docker is unavailable.

**reviewer-core** — the pure engine: `toReview` selection, prompt construction,
and a `run` with a stubbed model → grounded findings. No DB / GitHub / FS.

**e2e web** — see `e2e/README.md`. Deterministic agent-browser flows over the
main journeys (boot → PR list → PR detail; agents) against a real seeded stack.
No `chat`, no model key.

**mcp** — the devdigest-mcp server with a stubbed `fetch`: API client, domain
(resolve, wait, limiter, lock, mappers), every tool, and contract tests through
a real MCP client (tools/list shape and size budgets, output-schema validation,
no leaks, stdio framing of the built `dist/index.js`). Opt-in `npm run test:live`
runs against a dev stack (paid case only with `DEVDIGEST_MCP_LIVE_RUN=1`); never in CI.

## Running locally

```sh
# per package
cd client        && pnpm test           # + pnpm typecheck
cd reviewer-core && npm test
cd mcp           && npm test           # + npm run typecheck; test:live needs ./scripts/dev.sh

# server — the unit/integration split (see note below)
cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'   # unit, no Docker
cd server && pnpm exec vitest run .it.test                      # integration, needs Docker
cd server && pnpm test                                          # both

# browser e2e (needs the full stack + agent-browser CLI)
./scripts/dev.sh
npm i -g agent-browser && agent-browser install
cd e2e && npm install && npm test
```

## Conventions

- **Integration tests end in `*.it.test.ts`.** The unit lane excludes that glob
  (`vitest run --exclude '**/*.it.test.ts'`); the integration lane selects only
  it (`vitest run .it.test`). A DB-backed test that imports `test/helpers/pg.ts`
  must use the `.it.test.ts` suffix.
- **`server/package.json` may be `skip-worktree` on some clones** (a local variant
  diverges from the committed file); check with `git ls-files -v server/package.json`
  (`S` = skip-worktree, `H` = normal). Edits to a skip-worktree file are invisible to
  `git status`, so clear the flag before changing a script (see `server/Insights.md`).
  CI therefore invokes the split with `pnpm exec vitest run …` rather than relying on
  committed `test:unit` / `test:integration` scripts.
- **Hermetic by default.** Reach for `src/adapters/mocks.ts` (MockLLMProvider,
  MockGitClient) rather than real network/keys.
- **E2E specs are deterministic batch JSON** (`e2e/specs/*.flow.json`) using
  only `--url` / `--text` / `find` locators — never the AI `chat` command.
- **CI is path-filtered per package.** Cross-package source aliases are encoded
  in each workflow's `paths:` (e.g. `reviewer-core/**` triggers `server-unit`
  because the server type-checks against `../reviewer-core/src`).
- **`server/clones/**` is runtime data** (git-ignored) and never collected by
  any suite.

## Eval pipeline check — `verify:l06`

```sh
cd server && pnpm verify:l06
```

Runs 8 named vitest files (eval scoring, case helpers, dashboard helpers, run executor, shared
contracts byte-identity, the pre-push gate logic, the spec-present check, and one create/list
integration test). No model call, about 4 s; Docker is optional (the `.it` file self-skips without
it). Details: [`server/README.md`](server/README.md#pnpm-verifyl06). `server-unit.yml` triggers on
the paths this check reads.

## Pre-push gate

`.claude/hooks/pre-push-gate.py` is a Claude Code `PreToolUse` hook on `Bash` (registered in
`.claude/settings.json`). It gates only a `git push` run by Claude: other commands exit 0 at once.
For a push it runs the fixed command `pnpm verify:l06` in `server/` and allows the push only when it
passes; otherwise it exits 2 with the reason and the last 20 lines of output (secrets redacted).
A timeout or a failure to start also denies.

- **Timeouts:** 150 s internal (the check runs in its own process group, killed on timeout); 180 s
  hook timeout in `settings.json`. `PRE_PUSH_GATE_TIMEOUT_S` can only lower the 150 s, for tests.
- **Override (a person only):** start Claude Code with `PRE_PUSH_GATE_ACCEPT_RISK="<reason>"`. Each
  use is appended (reason redacted, cut to 500 chars) to `.claude/pre-push-gate/overrides.log`. An agent
  must never set it.
- **Detected:** `git push` anywhere in a compound command, `git -C <dir> push` with a bare or
  quoted dir, options before `push`, a path-prefixed binary (`/usr/bin/git push`).
- **Out of scope:** variable-expanded forms such as `$GIT push` or `g=git; $g push` are not detected,
  and a push from your own terminal is not gated.
- Tests: `server/test/pre-push-gate.test.ts` (part of `verify:l06`).

## Prompt logging tests

`prompt.assembled` records are asserted with unique marker strings (`not.toContain`) in
`reviewer-core/test/{prompt,run}.test.ts`, `server/test/prompt-log.test.ts` (config gating,
exact key set, pino redact) and the `reviews`/`conventions` `*.it.test.ts` files, which capture
pino via `buildApp({ logStream })` with `LOG_LEVEL=debug`.
