# devdigest-mcp

A local [MCP](https://modelcontextprotocol.io) server that lets an agent (Claude Code, Claude Desktop, any MCP client)
use DevDigest: list the reviewer agents, run a review on a PR, read its findings and the repo's conventions.

It is a **thin stdio client over the DevDigest REST API** (`http://127.0.0.1:3001`). It holds no DB connection and
no LLM keys, and imports nothing from `server/`. Design and acceptance criteria:
[Specs/devdigest-mcp-development-plan.md](Specs/devdigest-mcp-development-plan.md).

```mermaid
flowchart LR
  C["MCP client<br/>(Claude Code)"] <-- "stdio JSON-RPC" --> M["devdigest-mcp<br/>(this package)"]
  M -- "HTTP, loopback only" --> A["DevDigest API :3001"]
  A --> DB[("Postgres")]
  A -. "review runs" .-> L["LLM providers / GitHub"]
```

## Quick start

```sh
./scripts/dev.sh                 # the DevDigest stack, in ONE checkout
cd mcp && npm ci                 # installs and builds dist/ (the "prepare" script)
```

The repo's [`.mcp.json`](../.mcp.json) registers the server as `devdigest` for Claude Code (project scope). Restart
Claude Code in the repo, approve the server once, and check `/mcp`. Other clients: run `node mcp/dist/index.js` over stdio.

## Tools

| Tool | What it does | Writes / costs? |
|---|---|---|
| `list_agents` | Reviewer agents: `id, name, description, provider, model, enabled`. Never system prompts. | no |
| `run_agent_on_pr(repo, pr, agent)` | Re-syncs the PR list, starts (or attaches to) the review, waits up to `wait_seconds`, returns `{verdict, findings[]}` — or `status:"running"` with the exact `next` call | **yes — LLM tokens** |
| `get_findings(repo, pr, run_id?)` | Verdict + findings of finished runs: one `run_id`, or the latest run per agent. Can wait ≤ 60 s | no |
| `get_conventions(repo)` | The repo's **accepted** conventions (the L02 `repo-conventions` skill). Never runs the paid extraction | no |
| `get_blast_radius(repo, pr)` | **Not implemented yet** — always returns an error | no |

All arguments are flat scalars: `repo` = `"owner/name"` of a repo imported in DevDigest, `pr` = the GitHub PR number,
`agent` = a name or id from `list_agents`, or `"all"`. Optional: `wait_seconds`, `min_severity`
(`CRITICAL` | `WARNING` | `SUGGESTION`), and for `get_findings` `run_id` / `agent`.

Examples (what the model sends):

```text
list_agents()
run_agent_on_pr(repo="acme/payments-api", pr=482, agent="General Reviewer")
get_findings(repo="acme/payments-api", pr=482, run_id="…", wait_seconds=60)
get_conventions(repo="Kass271/dev-digest")
```

Results are concise: ≤ 50 findings (most severe first), titles ≤ 200 chars, rationale = first paragraph ≤ 280 chars,
≤ 24,000 chars per result. Full rationales and suggestions stay in the DevDigest UI.

### Behaviour of `run_agent_on_pr`

- Always re-lists the repo's PRs first — the only API route that updates `head_sha`.
- Attaches to an agent's active run if it started ≤ 45 min ago; an older "running" row is treated as stuck, a new run
  is started and `notices` says so.
- A per-PR lock makes parallel calls on one PR start one run.
- Limit: **10 review runs per 10 minutes** per server process (`agent:"all"` with N agents counts N).
- On client cancel it stops waiting but never cancels the run; read it later with `get_findings`.
- Each review also triggers the server's shared PR-intent step: real wall time is longer than the run's
  `duration_ms`, and the intent cost is stored on the PR, not on the run (see [Insights.md](Insights.md)).

## Configuration

Exactly two environment variables; everything else is a constant in `src/config.ts`.

| Variable | Default | Rule |
|---|---|---|
| `DEVDIGEST_API_URL` | `http://127.0.0.1:3001` | `http://` and a loopback host (`127.0.0.1`, `localhost`, `[::1]`), bare origin — anything else stops the server at start |
| `DEVDIGEST_MCP_RUN_WAIT_SECONDS` | `90` | 0–600; default for `run_agent_on_pr.wait_seconds` (90 s stays under Claude Code's 2-min auto-background) |

## Permissions

`run_agent_on_pr` costs money, so the repo pre-allows nothing: Claude Code asks before every call. To skip prompts for
the read-only tools, allow them in your **user** settings (`~/.claude/settings.json`), never `run_agent_on_pr`:

```json
{ "permissions": { "allow": [
  "mcp__devdigest__list_agents", "mcp__devdigest__get_findings",
  "mcp__devdigest__get_conventions", "mcp__devdigest__get_blast_radius"
] } }
```

## Errors

Every error names the next step. The 10 codes:

| Code | When | What to do |
|---|---|---|
| `api_unreachable` | API down or timed out | `./scripts/dev.sh`; if it was running, `touch server/src/server.ts` (dev watcher) |
| `api_error` | API 5xx / 4xx / unexpected response | check the API terminal; `cd mcp && npm ci` if versions drifted |
| `rate_limited` | API 429 or the 10-runs limit | wait; use `get_findings` for existing runs |
| `repo_not_found` | repo not imported | import it in the DevDigest UI (the message lists imported repos) |
| `pr_not_found` | no PR with that number | check the number (the message lists known PRs) |
| `agent_not_found` | unknown or ambiguous agent | `list_agents`, or pass the id |
| `agent_disabled` | agent disabled / none enabled | enable it in the UI → Agents |
| `run_not_found` | `run_id` not on this PR | `get_findings` without `run_id` |
| `invalid_input` | argument fails the schema (SDK message) | the message names the field and the expected form |
| `not_implemented` | `get_blast_radius` | use `run_agent_on_pr` / `get_findings` |

API error bodies are never forwarded (they can contain driver or GitHub messages); details stay in the API log.
Server logs are JSON lines on **stderr**; stdout is the MCP protocol only.

## Tests

```sh
npm test            # unit + contract, hermetic (no API, Docker or keys) — what CI runs
npm run test:live   # against a running dev stack; skips itself when the API is down
DEVDIGEST_MCP_LIVE_RUN=1 npm run test:live   # + one PAID review on the seeded PR #482
npm run smoke       # MCP Inspector CLI: tools/list + list_agents
npm run inspect     # MCP Inspector web UI on the built server (Connect → Tools → list_agents → Run)
```

The server never starts with the DevDigest app (`./scripts/dev.sh` does not run it). It runs only when started on
demand: `npm start`, `npm run smoke` / `npm run inspect`, or an MCP client that reads `.mcp.json`. The Inspector
version is pinned (2.18.0) in both scripts.

## Context cost

`/context` token audit (Lab 04), 2026-12-07: Claude Code 2.1.337, model claude-fable-5-2 (1M context), headless
`claude -p "/context" --mcp-config <cfg> --strict-mcp-config --setting-sources user`. Every GitHub config is read-only.
"Tool Search off" = `ENABLE_TOOL_SEARCH=false`; "on" = the default (unset), which defers all tool schemas.

| Step | Config | Tools | MCP tools | MCP instructions | Session total, Tool Search off | Session total, Tool Search on |
|---|---|---:|---:|---:|---:|---:|
| 1. Baseline | no MCP server | 0 | — | — | 33.2k | 15.5k |
| 2. + GitHub MCP, full | remote `/mcp/readonly`, `X-MCP-Toolsets: all` | 73 | 27.9k | 1.4k | 63.2k | 17.0k |
| 3a. Trimmed | `/mcp/readonly`, `X-MCP-Toolsets: pull_requests,repos` | 16 | 7.1k | 524 | 41.5k | 16.1k |
| 3b. Trimmed (used in the demo) | `/mcp/x/pull_requests/readonly` | 3 | 2.1k | 524 | 36.5k | 16.1k |
| 4. Own server | devdigest-mcp | 5 | 1.8k | 304 | 35.2k | 15.8k |
| 5. Tool Search over everything | devdigest + GitHub full | 78 | 29.8k | 1.7k | 65.5k | **17.3k** |

- **Trimming vs Tool Search.** Trimming removes tools: the model cannot call them, and the server's instructions shrink too
  (1.4k → 524). Tool Search keeps every tool callable but loads a schema only when a search finds it, at the cost of one extra
  round trip. Server instructions always load (devdigest: 304 tokens). Step 5: 65.5k → 17.3k with nothing removed.
- **Lab names vs the remote server.** `GITHUB_TOOLSETS` / `GITHUB_READ_ONLY` configure the local `github-mcp-server` binary. The
  remote endpoint used here does the same via the `X-MCP-Toolsets` header and the `/readonly` (or `/x/<toolset>/readonly`) URL.
  The full read-only set has 73 tools (the lab's ~160 includes the write tools).
- **`ENABLE_TOOL_SEARCH=auto` deferred nothing here**: with a 1M-token window, 29.8k of MCP tools stays under its threshold.
  Unset, `true` or `auto:1` defer everything.
- The model-visible definitions of the five devdigest tools are ~4.2k chars (≈1.8k tokens); output schemas (~4.7k chars on
  the wire) are for validation only. Both budgets are enforced by `test/contract/tools-list.test.ts`.

## Future

- `GET /runs/:id` → `get_findings(run_id)` without `repo`/`pr`; a PR lookup route without the GitHub sync side effect.
- `GET /pulls/:id/blast-radius` → implement `get_blast_radius` (homework; reserved contract in `src/tools/get-blast-radius.ts`).
- SSE instead of polling; MCP Tasks extension; progress notifications.
- Self-review rules for `mcp/**` (`.claude/skills/pr-self-review/`) — separate PR to `main`.
