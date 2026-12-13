# mcp — Insights

### 2026-12-06 - S0 gate: MCP TypeScript SDK v2.4.0 meets every automated requirement
- **Category:** Improvement
- **Where:** `mcp/package.json` (`@modelcontextprotocol/server` 2.4.0, `@modelcontextprotocol/client` 2.4.0 dev, `zod` 4.6.7, all pinned exact), `mcp/Specs/devdigest-mcp-development-plan.md` §2 U1-U3/U7
- **Evidence:** A scripted gate (`node spike/gate.mjs`, Node 24.21, exit 0) passed: U1 `McpServer` + `registerTool({description,inputSchema,outputSchema,annotations})` + `instructions` (read back via `client.getInstructions()`), `StdioServerTransport` from `@modelcontextprotocol/server/stdio`, `InMemoryTransport.createLinkedPair()`; `z.object({...}).strict()` emits `additionalProperties:false`. U3: a tool with `outputSchema` may return `isError:true` without `structuredContent`. U7: Node `fetch` POST sends no `Origin` header. The SDK requires Zod **4** (`dependencies.zod ^4.2.0`), unlike Zod 3 in server/client.
- **Suggestion:** Keep v2 pinned exactly; record the Zod-4 split in `mcp/AGENTS.md`. The emitted input schema carries a `$schema` key and `z.number().int()` adds `maximum: 9007199254740991`, so set explicit bounds and count `$schema` in the `tools/list` size budget.

### 2026-12-06 - SDK input-validation errors come back as isError results with a fixed SDK prefix
- **Category:** Improvement
- **Where:** `mcp/node_modules/@modelcontextprotocol/server/dist/mcp-oHn3ureC.mjs:1642` (`validateToolInput`), plan §5.7 `invalid_input`
- **Evidence:** U2 in the S0 gate: invalid `repo`/`pr` returned `isError:true` (not a JSON-RPC error) with text `Input validation error: Invalid arguments for tool echo: repo: Invalid string: must match pattern …, pr: Too small …`. The text is built by the SDK from the Zod issues; there is no formatting hook.
- **Suggestion:** Do not re-validate in handlers. Put the forward-leading hint into each field's Zod error message (e.g. `repo: 'use "owner/name" of a repo imported in DevDigest'`, `agent: 'use a name or id from list_agents, or "all"'`) so the SDK text names the next step; the `invalid_input` code is this SDK result.

### 2026-12-06 - A real review run took 22.8 min, longer than the 15-min stale-run threshold
- **Category:** Problem
- **Where:** `mcp/src/config.ts` (`STALE_RUN_MS` = 900,000), plan §R C-2 / A10 / R14; data from `GET /pulls/f1377fa4-…/runs` (PR #3, General Reviewer, run `309d1884`)
- **Evidence:** While capturing S1 fixtures, the live API reported `duration_ms: 1368324` (22.8 min, 364k tokens in, 270k out) for a run that finished `done`. With the plan's 15-min rule, a second `run_agent_on_pr` call at minute 16 would treat this healthy run as stuck and start a duplicate paid run. The seeded PR #482 run took 3.6 s, so durations vary by three orders of magnitude (U8).
- **Suggestion:** Decide before S4 whether to raise `STALE_RUN_MS` (e.g. 45 min) or keep 15 min and accept duplicates for very large PRs; record the decision in the plan.

### 2026-12-06 - npm 11 skips dependency install scripts but still runs the package's own prepare
- **Category:** Improvement
- **Where:** `mcp/package.json` (`"prepare": "npm run build"`)
- **Evidence:** `rm -rf node_modules dist && npm ci` on npm 11.19 warned that `esbuild` (postinstall) and `fsevents` install scripts were not run, yet `prepare` built `dist/` and Vitest 2 ran 58 tests fine (esbuild's platform binary arrives as an optional dependency).
- **Suggestion:** Keep `prepare`; do not add `npm install-scripts approve` steps. If a future Vitest needs esbuild's postinstall, note it in `mcp/AGENTS.md`.

### 2026-12-06 - Follow-up: A real review run took 22.8 min, longer than the 15-min stale-run threshold
- **Category:** Problem
- **Refers to:** "2026-12-06 - A real review run took 22.8 min, longer than the 15-min stale-run threshold"
- **Update:** fixed
- **Evidence:** The user approved raising the threshold: `STALE_RUN_MS` = 2,700,000 (45 min) in `mcp/src/config.ts`; the plan is updated as rev 2.1 (C-2, A10, §3.4, §5.3, R14, AC-18 now test 46 vs 44 min).

### 2026-12-06 - Most of tools/list is output schemas the model never reads; budget the model-visible part
- **Category:** Contradiction
- **Where:** `mcp/test/contract/tools-list.test.ts`, `mcp/src/tools/schemas.ts` (outputs), plan §R rev 2.2 / AC-9 / §7.2
- **Evidence:** At S5 the `tools/list` wire response was 10,529 chars, above the plan's 8,000. Dropping `.int()` from output schemas (each added `±9007199254740991` bounds) cut it to 9,595. Breakdown: model-visible `{name, description, input_schema}` = 4,159 chars; the rest is `outputSchema` (≈4.1k, the review outcome shape twice), annotations, titles and 9 SDK-added `$schema` keys (513). MCP spec 2026-07-28 (server/tools) calls `outputSchema` "for validation of structured results"; client best practices put context minimisation on the host; the Claude API tool shape (platform.claude.com define-tools) has no output-schema field.
- **Suggestion:** Budget what the model reads (≤ 5,000, now enforced) plus a 10,000-char wire guard; keep output schemas for validation. Confirm with Claude Code `/context` in S8 that output schemas never reach the model; if they do, revisit.

### 2026-12-06 - agent_runs.duration_ms excludes the shared diff + intent pre-work, so real wait time is much longer
- **Category:** Problem
- **Where:** `server/src/modules/reviews/run-executor.ts:115-134` (intent derived before `agentStart`), `mcp/src/tools/run-agent-on-pr.ts` (wait budget), plan U8 / A9
- **Evidence:** S6 live run (`DEVDIGEST_MCP_LIVE_RUN=1`, General Reviewer on seeded PR #482, empty diff): the MCP call took 28 s wall time from start to `done`, while the run row reports `duration_ms: 4697` and `cost_usd: 0.00011`. The API calls on the write path take < 0.4 s each (curl timing), so ~23 s is the per-review diff load + `intent.forReview` LLM call, whose cost is stored on `pr_intent`, not on the run (comment at `run-executor.ts:117`). The earlier 22.8-min run (`duration_ms`) therefore understates its wall time too.
- **Suggestion:** Size wait budgets and the 45-min stale threshold on wall time (`ran_at` → done), not `duration_ms`; record wall times in S8 (U8). The cost a user pays per MCP review = run `cost_usd` + the PR's intent cost.

### 2026-12-06 - mcp/src/domain imports the outbound HTTP adapter instead of a port (Onion layering)
- **Category:** Contradiction
- **Where:** `mcp/src/domain/resolve.ts:1` (`ApiError`, `DevDigestApi` from `../api/client.js`), `mcp/src/domain/wait.ts:1` (`DevDigestApi`), `mcp/src/domain/*` (DTO types from `../api/schemas.js`); rule: `.claude/skills/onion-architecture`, plan §4 layering tools → domain → api
- **Evidence:** Import grep for the item-3 verification report: `api/` imports only `config`/`errors` and `domain/` never imports `tools/` or the SDK, so the direction is inward except that `domain/` depends on the concrete adapter class and its error type. Strict Onion requires the domain to own an interface (port) that the adapter implements.
- **Suggestion:** Add a `domain/ports.ts` (`ApiPort` with the methods `Resolver`/`waitForRuns` use, plus a domain not-found signal) and let `api/client.ts` implement it; no behaviour change, existing unit tests stay green. Pending user decision.

### 2026-12-06 - Follow-up: mcp/src/domain imports the outbound HTTP adapter instead of a port (Onion layering)
- **Category:** Contradiction
- **Refers to:** "2026-12-06 - mcp/src/domain imports the outbound HTTP adapter instead of a port (Onion layering)"
- **Update:** fixed
- **Evidence:** User approved. Added `src/domain/model.ts` (read models) and `src/domain/ports.ts` (`ReviewApiPort`, `StartTarget`, `isNotFoundError` duck-typed contract); `DevDigestApi implements ReviewApiPort` (compile-time check that the Zod schemas satisfy the domain models); domain and tools now type against the port. New `test/unit/layering.test.ts` (3 tests) fails when `domain/` imports `../api/client.js` (mutation-checked). Typecheck clean; 179 hermetic + 6 live tests pass; Inspector smoke OK. `tools/common.ts` still imports `ApiError`/`toToolError` from `api/` on purpose: adapter-to-adapter error translation in the outer ring.

### 2026-12-06 - Follow-up: Most of tools/list is output schemas the model never reads; budget the model-visible part
- **Category:** Contradiction
- **Refers to:** "2026-12-06 - Most of tools/list is output schemas the model never reads; budget the model-visible part"
- **Update:** confirmed
- **Evidence:** S8 (U5/U6), Claude Code 2.1.337, model claude-fable-5-2. Headless `claude -p "/context"` with only `.mcp.json` vs an empty MCP config: devdigest adds "MCP server instructions 270" tokens (loaded) and "MCP tools (deferred) 1.8k" (list_agents 142, run_agent_on_pr 502, get_findings 558, get_conventions 262, get_blast_radius 290) — deferred, so 0 in context until tool search loads one. 1.8k tokens ≈ the 4,159 model-visible chars (≈2.4 chars/token for schema JSON); including output schemas (+≈4.1k chars) would be ≈3.5k. The user's interactive `/context` totals (MCP tools 7.3k → 7.8k after use, instructions 3.2k) are for ALL servers (github + claude.ai connectors), not devdigest alone. Demo run on PR 482: `done`, `duration_ms` 5104, `cost_usd` 0.00011.
- **Suggestion:** Attribute MCP context per server with `/context` (its per-tool table), not the category totals; keep the AC-9 model-visible budget.

### 2026-12-06 - pr-self-review gate ignores a stacked PR's base, so a passing review reads as stale
- **Category:** Problem
- **Where:** `.claude/skills/pr-self-review/scripts/report.py` (`status`: `scope(base_ref=args.base)`), `.claude/skills/pr-self-review/scripts/common.py:108-118` (`resolve_base` defaults to `origin/main`), `.claude/hooks/pr-self-review-gate.py:68` (calls `status` without `--base`)
- **Evidence:** Self-review of `feat/lab_mcp` (stacked on `feat/dev-agents`) with `--base feat/dev-agents` finished PASS (0 critical, 10 medium; report `feat_lab_mcp/29e1830fc7….json` stores `"base": "f3b377e…"`). `report.py status --base feat/dev-agents` → `pass`; plain `report.py status` (what the gate runs) → `{"state": "stale", "reason": "files changed since the report was written"}` because it hashes the diff against `origin/main`, which also contains PR #3. The gate would therefore refuse `gh pr create` for every stacked PR. Also: `route.py` has no rule for `mcp/**` (falls to `other` with only `security`) and `checks.py` runs no typecheck/tests for the `mcp` package.
- **Suggestion:** In `status`, when `--base` is not given, use the `base` stored in the report to recompute `diff_hash`; add `mcp/**` routing and npm checks for `mcp/` in the planned follow-up PR to `main`.

### 2026-12-06 - Follow-up: pr-self-review gate ignores a stacked PR's base, so a passing review reads as stale
- **Category:** Problem
- **Refers to:** "2026-12-06 - pr-self-review gate ignores a stacked PR's base, so a passing review reads as stale"
- **Update:** fixed
- **Evidence:** `report.py status` now finds the report first and hashes the diff against the report's stored `base` (`--base` still overrides; reports without `base` fall back to `origin/main`). Checked in a clean worktree at 29e1830 with the PASS report: plain `status` → `pass` (exit 0), `--base origin/main` → `stale` (old behaviour), after editing a file → `stale`, unknown branch → `missing`. `mcp/**` routing and mcp checks in `checks.py` are still open.

### 2026-12-07 - DevDigest syncs only a repo's 50 most recently updated PRs, so devdigest-mcp cannot reach older ones
- **Category:** Problem
- **Where:** `server/src/adapters/github/octokit.ts:44-51` (`pulls.list({ state: 'all', sort: 'updated', direction: 'desc', per_page: 50 })`), `mcp/src/domain/resolve.ts` (`resolvePr` → `pr_not_found`)
- **Evidence:** A course check asked to review PR #3 "test: Add vulnerable security-demo fixture". That PR exists only in the course repo `ai-agentic-engineering-neo/dev-digest` (closed, last updated 2026-06-13). `gh api …/pulls?state=all&sort=updated&per_page=50` does not include #3, and the server has no route to import one PR by number. Importing that repo would therefore still give `pr_not_found` for #3, and the `known` list in the error would not show it.
- **Suggestion:** Server side, fetch a missing PR on demand with `pulls.get(number)` when `/repos/:id/pulls` lacks the requested number, or page further. MCP side, until then, say in the `pr_not_found` hint that only the 50 most recently updated PRs are synced. To review an old course PR, recreate it as a new PR in the fork.

### 2026-12-07 - run_agent_on_pr / get_findings return no run duration, so the model guesses it
- **Category:** Improvement
- **Where:** `mcp/src/domain/mappers.ts` (`OutcomeRun`: run_id, agent, status, verdict, score, findings_count, failure_reason), `mcp/src/tools/schemas.ts` (`RunOutcomeSchema`)
- **Evidence:** Headless check (devdigest-mcp only, `DEVDIGEST_MCP_RUN_WAIT_SECONDS=600`): Security Reviewer on Kass271/dev-digest PR #3 → `list_agents` → `run_agent_on_pr` → `get_findings` ×5 → `done` (run `3fcb33c0…`, one run started, approve, 0 findings, `duration_ms` 881,252 = 14.7 min, wall 15.2 min, $0.039 run + $0.25 Claude). The model's answer said "the run took about five minutes": the result has no duration, so it estimated from its own polling.
- **Suggestion:** Add `elapsed_s` per run (`now − ran_at`, wall time, not `duration_ms`; see the 2026-12-06 entry) to the outcome and its output schema, within the AC-9 size budget.

### 2026-12-07 - With list_agents in hand, Claude ran "the closest match" for an unknown agent and started a paid run
- **Category:** Problem
- **Where:** `mcp/src/instructions.ts`, `mcp/src/tools/schemas.ts` (`runAgentField`), `mcp/src/errors.ts` (`agentNotFound`)
- **Evidence:** Lab 04 checklist item 4, headless prompt "Run the "Perf Wizard" agent on Kass271/dev-digest PR 3": `list_agents` → `run_agent_on_pr(agent="Performance Reviewer")`. A paid run (`1f418f86…`) started without asking, and `agent_not_found` was never reached because the model checked the list itself. Unit tests of the error text could not catch this. Fixed in 0109565: the instructions and the agent field say never to substitute. Re-run: only `list_agents`, 0 runs, "Did you mean Performance Reviewer?".
- **Suggestion:** For write tools, guard model behaviour in the instructions too, not only in the error path, and keep live prompt checks for cost-bearing tools; error-path unit tests don't exercise the path the model actually takes.

### 2026-12-07 - ENABLE_TOOL_SEARCH=auto defers nothing on a 1M-context model; the default (unset) defers everything
- **Category:** Contradiction
- **Where:** `mcp/README.md` "Context cost" (Lab 04 token audit); Lab 04 slides ("ENABLE_TOOL_SEARCH=auto, on by default")
- **Evidence:** Claude Code 2.1.337, claude-fable-5-2 (1M window), headless `/context` with devdigest + GitHub full read-only (78 tools, 29.8k tokens of MCP tools). `ENABLE_TOOL_SEARCH=auto` gave a session total of 66.0k with all tools loaded, the same as `=false` (65.5k). Unset, `true` and `auto:1` gave 17.3k with "MCP tools (deferred) 29.8k". `auto` evidently switches on only past a share of the context window that 29.8k does not reach.
- **Suggestion:** When measuring or demoing Tool Search, leave the variable unset or set `true`, not `auto`; say which value was used next to every `/context` number.

### 2026-12-07 - Follow-up: pr-self-review gate ignores a stacked PR's base, so a passing review reads as stale
- **Category:** Problem
- **Refers to:** "2026-12-06 - pr-self-review gate ignores a stacked PR's base, so a passing review reads as stale"
- **Update:** regressed
- **Evidence:** Every fix so far opened a new gate hole. (1) da7e5da trusted the report's own stored base, so a narrower `--base HEAD~1` report passed. (2) 8fb696d trusted it when any remote ref forked there, which is still bypassable. (3) 364f42c parses the PR base from the command text in `.claude/hooks/pr-self-review-gate.py` (`CREATE_BASE`). That regex matches inside `--body`/`--title`, takes the first `--base` (gh uses the last) and lacks a `-B` word boundary: `--body "… --base HEAD~1"` → `HEAD~1`, `--base HEAD~1 --base main` → `HEAD~1`, `--title Fix-Bug` → `ug`. Line 101 also passes a raw revision when `origin/<B>` is missing. Self-review on 364f42c: BLOCKED (CRITICAL F-1, plus HIGH: merge selectors that aren't numbers check the current branch's PR, and `gh pr edit --base` is ungated).
- **Suggestion:** Don't let the gate depend on a base the agent can choose without argv-level parsing (`shlex`, last flag wins, deny when it can't parse unambiguously), a strict refname that must exist as `origin/<B>`, merge-selector resolution, and gating of base changes (`gh pr edit --base`, MCP `update_pull_request`). Build that as its own PR to `main`. Until then, keep `status` on `origin/main` and let a person accept the risk for stacked PRs.

### 2026-12-07 - The Lab 04 three-call workflow does not happen in one prompt
- **Category:** Contradiction
- **Evidence:** The Lab 04 checklist expects `list_agents → run_agent_on_pr → get_findings`. On Kass271/dev-digest PR #5, run `8016b703` finished in about 29 s, inside the default 90 s wait. The headless prompt "Review PR #5 … with the Security Reviewer … Are there critical findings?" called only `list_agents → run_agent_on_pr` ($0.23, 3 turns), because the outcome already carries the verdict and findings (`buildOutcome`, rationale cut to 280 chars). That matches the design (`src/instructions.ts:9-10`: get_findings only for `status: "running"` or for existing reviews).
- **Suggestion:** Demo the third step with a second prompt ("show all findings of the latest Security Reviewer run on PR #5"), or with a run longer than `wait_seconds`, and say so in the README. Don't remove findings from the run outcome just to force the extra call.

### 2026-12-13 - Plain `npx vitest` downloads Vitest 5 when deps are not installed
- **Category:** Problem
- **Where:** `mcp/package.json` (`"vitest": "^2.1.9"`), `.claude/skills/sdd-workflow/SKILL.md` §4
- **Evidence:** With no `mcp/node_modules`, `npx vitest --version` printed "package was not found and will be installed: vitest@5.1.2" and ran 5.1.2, not the pinned 2.1.x; `server/`, `client/`, `reviewer-core/` resolve their local 2.1.9.
- **Suggestion:** Agents call `npx --no-install vitest …` (fails instead of fetching) or `npm test`, and run `npm ci` in `mcp/` first; the readonly-bash hook already accepts the `--no-install` form.

### 2026-12-13 - Follow-up: Plain `npx vitest` downloads Vitest 5 when deps are not installed
- **Category:** Problem
- **Refers to:** "2026-12-13 - Plain `npx vitest` downloads Vitest 5 when deps are not installed"
- **Update:** new evidence
- **Evidence:** The `sdd-workflow` skill was renamed to `implement` the same day; the `npx --no-install vitest` rule now lives in `.claude/skills/implement/SKILL.md` §6.
