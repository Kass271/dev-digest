# SDD workflow audit — agents, skills, handoffs, token cost

Date: 2026-12-13 · Branch: `feat/lab05-sdd` · Scope: `.claude/agents/*`, `.claude/skills/*`,
`.claude/hooks/*`, `.claude/agents/README.md` (Flow, Token budget rules), `TESTING.md`.

Proposed flow under audit: specreator → implementation-planner → implementer (new chat,
multi-agent) → architecture-reviewer → test-writer → plan-verifier.

---

## 1. Executive summary

The agents themselves are well built: clear single responsibilities, explicit "Clarification
needed" exits, read-only reviewers, structured outputs, evidence rules and stop rules. The
weak points are **between** the agents and in the **order** proposed:

1. **The proposed order reviews and tests code before anyone checks it is complete.**
   plan-verifier last means a MISSING acceptance criterion is found after an Opus architecture
   review and a test-writer pass, both of which then run again. Run plan-verifier first, as the
   cheap completeness gate (§4).
2. **Test writing is owned twice.** The implementer "adds the tests the plan asks for", and a
   separate test-writer stage follows. In Single-Agent mode the planner puts tests in the
   implementer's steps; a later test-writer pass duplicates them. Ownership must follow the
   execution mode (§5.1).
3. **The same test suites run 4–5 times per feature**: implementer baseline + per-step Verify +
   checkpoints + whole-change, test-writer baseline, plan-verifier re-run, `checks.py` inside
   pr-self-review. Only two of those are needed (§5).
4. **The diff is reviewed three times**: architecture-reviewer, security-reviewer and the
   pr-self-review domain subagents apply the same skills, `rubric.md` and `baseline.json` to the
   same diff (§3, F-12).
5. **The handoffs live in the session scratchpad**, but the proposed flow starts implementation in
   a **new chat**. The plan, Verification ledger and Context pack must be persisted to a durable
   path, or the new chat cannot find them (F-1).
6. **Two agents are missing from the proposed flow**: security-reviewer (DevDigest feeds untrusted
   PR content into prompts and is multi-tenant) and doc-writer. The pr-self-review gate is the
   mandatory last step and is not listed.

Expected effect of the recommendations: roughly **40–60 % fewer tokens in the implementation
stage** (no duplicated baselines, targeted tests, no full skill loads), **one Opus review round
saved** whenever the verifier catches a gap, and no lost handoffs across chats.

---

## 2. Inventory

| Stage | Agent | Model | Writes | Runs commands | Main input | Main output |
|---|---|---|---|---|---|---|
| Spec | specreator | opus | own spec `.md` | no | request + design sources | Input needed → spec + Spec report |
| Options (opt.) | brainstorm | opus | no | no | task | options + scorecard |
| Plan | implementation-planner | opus | no | no | approved spec | R1 Analysis → R2 Plan + Ledger + Context pack |
| Build | implementer | sonnet | code + tests | yes | plan / task | Implementation report |
| Tests | test-writer | sonnet | test files only | yes | plan + report / gaps | Test report |
| Verify | plan-verifier | sonnet | no (hook-enforced) | read-only allowlist | Ledger + report | PASS/PARTIAL/MISSING ledger |
| Review | architecture-reviewer | opus | no | no | diff files + Context pack | findings JSON |
| Review | security-reviewer | sonnet | no | no | diff files + hand-off | findings JSON (source → sink) |
| Docs | doc-writer | sonnet | `.md` only | no | plan / report | Doc report |
| Gate | pr-self-review (skill) | session | report via `report.py` | yes (`checks.py`) | the whole branch | pass/block verdict |

Enforcement reality (README line "Only `tools` and the agent-scoped `readonly-bash` hook … are
enforced"): every write restriction of specreator, implementer, test-writer and doc-writer is a
prompt rule. That is acceptable for a local workflow, but see F-15.

---

## 3. Findings

Severity: **H** = causes rework, lost work or a wrong result · **M** = waste or ambiguity ·
**L** = hygiene.

### Handoffs and traceability

| ID | Sev | Finding | Evidence | Recommendation |
|---|---|---|---|---|
| F-1 | H | Plan, Verification ledger and Context pack are kept in the scratchpad, which is session-scoped. The proposed flow starts implementation in a new chat, so the artifacts are not reachable; the user ends up pasting the plan, and the ledger/pack (the token-saving artifacts) are usually dropped. | `implementation-planner.md` last line ("saves … to the scratchpad"); README "Token budget rules → Artifacts" | Persist per feature in `.claude/work/<feature>/`: `plan.md`, `ledger.md`, `context-pack.md` (tracked), `reports/` and `diffs/` (git-ignored). Planner is read-only, so the main session writes them. |
| F-2 | H | Nobody closes the spec loop. `implemented` is "set by a human when plan-verifier passed against it", but plan-verifier checks the **plan ledger**, not the spec. If a fix round changes behaviour, the spec silently drifts. | `spec-writing/SKILL.md` §3; `plan-verifier.md` "Ledger" | Add a **Spec coverage** section to the verifier output: one row per spec FR/AC/EC/NFR/V ID → ledger row → verdict. The human sets `implemented` from that table. |
| F-3 | M | The planner copies "FR, AC and EC IDs" and `V-n`, but NFRs are not named. An NFR verified only by an inspection `V-n` survives; an NFR mapped to an AC may not be visible in the ledger. | `implementation-planner.md` "Sources of requirements" | Say explicitly: every spec `NFR-n` appears in the ledger, with its AC or V-n. |
| F-4 | M | Spec feasibility feedback arrives only **after** the human approved the spec. The planner refuses non-`approved` specs, so a Spec feedback item forces approve → revise → re-approve → re-plan. | `implementation-planner.md` table row 2 | Add a **feasibility mode**: planner round 1 may run on an `in-review` spec, returning only Challenges + Spec feedback (no plan). Run it in parallel with the human review. |
| F-5 | M | The planner always asks for the execution mode, even when the user already said which one. That is one extra Opus round trip; if round 2 is a fresh call instead of a SendMessage resume, the planner repeats its whole orientation (CLAUDE.md, AGENTS, Insights, README, spec, code). | `implementation-planner.md` "Always ask, even when one mode is clearly better"; README Flow step 1 doesn't say "resume" | Accept `Execution mode:` in round-1 input and skip the question when present. README: "round 2 = SendMessage to the same planner", as already done for specreator. |
| F-6 | M | Fix routing has no artifact. "Main session decides" which of the verifier gaps / reviewer findings / failing tests go to whom; nothing records the decision, so re-review cannot check against it. | README Flow step 5 | Introduce a **Fix list** (`reports/fix-list.md`): `ID · source (PV/AR/SR/TW) · file:line · fix · owner · status`. Re-review mode takes this file, not raw reports. |
| F-7 | M | Implementation report duplicates verifier work: "Verification evidence: per command, the tail of its output". The verifier re-runs everything and "does not trust the report". | `implementer.md` Output format | Replace with `command → pass/fail (n tests)` one-liners. Saves output tokens in every task and keeps the report < 40 lines. |
| F-8 | L | Stale name after the rename: brainstorm says "The `planner` turns the chosen option…". | `brainstorm.md:12` | Rename to `implementation-planner`. |

### Responsibilities and coverage

| ID | Sev | Finding | Evidence | Recommendation |
|---|---|---|---|---|
| F-9 | H | Test ownership is ambiguous. implementer: "Add the tests the plan asks for"; planner Single-Agent: "tests … are in the same step, because no test-writer runs"; Multi-Agent: test-writer tasks. The proposed flow adds a test-writer stage **after** either mode. | `implementer.md` "Tests"; `implementation-planner.md` Single-/Multi-Agent | Rule in one place (README + both agents): **Single-Agent** → implementer writes new tests; test-writer only for verifier gaps. **Multi-Agent** → test-writer owns all new tests; implementer only updates existing tests broken by an *intended* behaviour change, and says so under Deviations. |
| F-10 | M | The `mcp` module is missing from implementer and test-writer. implementer's description lists "server, client, reviewer-core, e2e"; test-writer has client/server/reviewer-core guidance only, no `mcp` conventions (stubbed `fetch`, contract tests, `npm`). The planner does list `mcp`. | `implementer.md` frontmatter; `test-writer.md` "Skills", "Backend tests" | Add `mcp` (npm, `mcp/AGENTS.md`, contract-test conventions) to both. |
| F-11 | M | The proposed flow omits security-reviewer. DevDigest's threat model (untrusted PR text → prompts, workspace tenancy, SSRF) is exactly what the architecture reviewer is told **not** to review. | `architecture-reviewer.md` "Never report → security issues" | Keep security-reviewer, in parallel with architecture-reviewer; skip it only when the plan's Reviewer hand-off lists no security-sensitive spot **and** the diff touches no `server/src/modules`, `adapters`, `prompts` or client rendering of untrusted text. |
| F-12 | M | Triple review of the same diff. architecture-reviewer + security-reviewer, then pr-self-review starts one domain subagent per domain/chunk with the same skills, `rubric.md` and `baseline.json`. `checks.py --run` also re-runs typecheck + tests per package. | `pr-self-review/SKILL.md` steps 2–3 | Add a **reuse mode** to pr-self-review: if the AR/SR reports were produced on the current `diff_hash`, merge their findings JSON (same schema) into `draft.json` and skip step 3. `report.py` still computes the verdict deterministically, so the gate keeps its integrity. Otherwise run as today. |
| F-13 | M | Insights are re-read by nearly every agent. `server/Insights.md` is 40 KB (≈10 K tokens). specreator, planner, test-writer and security-reviewer read it in full every run; architecture-reviewer only without a Context pack. | sizes: server 40 KB, mcp 18 KB, client 16 KB, core 14 KB | The Context pack already distils applicable entries — make it the **default input** for implementer, test-writer and security-reviewer too (today only architecture-reviewer and plan-verifier use it). Full `Insights.md` only for specreator and planner. |
| F-14 | L | doc-writer is missing from the proposed flow; the implementer updates docs only when the plan has a docs step. | README Flow step 6 | Keep doc-writer as an optional final step, parallel with the fix round once the verifier passes (it only edits `.md`). |
| F-15 | L | Write scopes are prompt-only. A `PreToolUse` hook (like `readonly-bash.py`) on Write/Edit for test-writer (test globs only), specreator (`**/Specs/**`, `docs/specs/**`) and doc-writer (`*.md`) is ~30 lines of Python and makes the separation real. | README "Only `tools` and … readonly-bash are enforced" | Add an agent-scoped `path-guard.py` hook with a per-agent allowlist. |

### Skills

| ID | Sev | Finding | Recommendation |
|---|---|---|---|
| S-1 | M | Skills are loaded **whole** by the implementer, although the planner already distilled "at most 3 rules per step". A UI lane loads `frontend-architecture` (14 KB) + `react-best-practices` (8 KB) + `next-best-practices` (4 KB) + `typescript-expert` (15 KB) ≈ **10 K tokens**, carried in context for up to 120 turns. | Implementer uses the plan's named rules; loads a full skill only when a step needs more than the named rules, or when it touches an unplanned file. |
| S-2 | M | `typescript-expert` (15 KB, generic: type-level programming, monorepos, migrations) is routed to every ui/backend/core/contracts/e2e file. For implementers it is mostly noise. | Keep it in `routing.json` for review, but mark it "load only for type-level work" in the planner's rule-picking guidance. |
| S-3 | M | No skill describes the **workflow itself** (artifact paths, ledger format, fix list, gates, test ownership, test command conventions). The contract lives in the agents README and is restated piecemeal in six agent prompts — and has already drifted (F-8, F-9, F-10). | New skill **`sdd-workflow`**: artifact layout, ID conventions (FR/AC → S → T → ledger → fix list), gate criteria, test-command conventions (§5.3). Agents reference it instead of restating it. |
| S-4 | L | `react-testing-library` (19 KB) contradicts the repo in four places (userEvent, MSW…); test-writer carries a "Repo overrides" list to compensate. | Move the overrides into the skill (a "DevDigest overrides" section) or a small `devdigest-testing` skill, so every consumer gets them. |
| S-5 | — | `spec-writing` is solid (lifecycle, EARS, traceability matrix, self-check). Overlap with `analysis-checklist.md` is intentional (progressive disclosure). No change. |
| S-6 | — | `engineering-insights`, `onion-architecture`, `frontend-architecture` are used consistently. No redundancy found between them. |

---

## 4. Execution order: where plan-verifier belongs

Problems with the proposed order (Impl → Arch → Test → Verify):

- Architecture review before tests: every fix after the review is untested, and test-writer may
  expose bugs whose fixes then need a second review.
- Verifier last: a MISSING item is found after an Opus review and a test pass on incomplete code.
- Test-writer after a Single-Agent implementer duplicates tests.

**Recommendation — plan-verifier runs twice, cheaply:**

1. **Completeness gate (right after the last implementation wave + tests).** Sonnet, ledger-driven,
   no reviewer has run yet. MISSING items go back to the implementer before any Opus tokens are
   spent on review. This is the single authoritative whole-change test run (§5).
2. **Closure (after the fix round), scoped.** Only the ledger rows touched by the Fix list, plus
   the Spec coverage table (F-2). The README's ">5 fixes" threshold is fine for a full re-run.

Reviewers run **after** the completeness gate and **in parallel** with each other. If wall-clock
matters more than tokens, run verifier + reviewers in parallel (they are all read-only); you then
accept one extra review round when the verifier finds gaps.

---

## 5. Token consumption: implementer and tests

### 5.1 Where the implementer's tokens go today

Measured on this repo (2026-12-13):

| Run | Wall time | Raw output | Filtered (`grep` or `--reporter=dot --silent`) |
|---|---|---|---|
| client `pnpm test` (60 files, 243 tests) | 12.5 s | 139 lines / 10 KB, mostly `act()` and chart warnings on stderr | 2 lines (grep) · 77 lines / 7 KB (dot, still noisy) |
| server unit lane (33 files, 343 tests) | 4.6 s | 47 lines / 2 KB | 43 lines (dot) |
| client `vitest related <one file> --run` | 1.8 s | 28 tests | — |

A single run is not expensive. The cost comes from **how often** runs happen and **how long
their output stays in context**:

1. **Baseline per task.** Every implementer (and test-writer) re-runs tests + typecheck of every
   touched package before its first edit. With 3 implementer tasks + 1 test-writer that is 4
   identical baselines.
2. **Per-step Verify.** The planner gives "every step a Verify command"; in practice that is often
   the whole package suite, so an 8-step lane runs the suite 8+ times plus checkpoints plus
   whole-change.
3. **Context accumulation.** Each output stays in context for all remaining turns (`maxTurns:
   120`). With prompt caching it is billed as cache reads on every later turn — an early 10 KB
   blob is re-read ~50–100 times.
4. **Failure loops.** On a failure the full output is re-read, up to 2 fix attempts per check.
5. **Writing tests** (Single-Agent) and then **iterating on them** — the dearest part, and a
   duplicate of test-writer when both run (F-9).
6. **Full skill loads** (S-1) and **long Verification evidence** in the report (F-7).

### 5.2 Redistribution

| Activity | Today | Recommended owner |
|---|---|---|
| Baseline (tests + typecheck per touched package) | each implementer and test-writer | **main session, once**, before wave 1 → `reports/baseline.md`; agents read it |
| Per-step check | step's Verify (often full suite) | **implementer**: `tsc` for the package + `vitest related <changed files> --run` |
| Checkpoint (contract wave, end of lane) | implementer full suite | implementer: typecheck + package unit lane, once per lane |
| New tests | implementer and/or test-writer | per mode (F-9) |
| Whole-change suite, integration lane (Docker) | implementer, verifier, `checks.py` | **plan-verifier** (completeness gate) + `checks.py` (final gate). Nobody else. |
| Test-writer run | its baseline + all package tests | only its new/changed test files, then `related` for the code under test |

### 5.3 Test command conventions (put in the `sdd-workflow` skill, S-3)

```sh
# per step (implementer) — only what the change can break
cd client && pnpm exec vitest related src/path/Changed.tsx --run --reporter=dot --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"
cd server && pnpm exec vitest related src/modules/x/service.ts --run --exclude '**/*.it.test.ts' --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"
pnpm typecheck 2>&1 | tail -20            # tsc prints nothing on success

# lane checkpoint — changed since the base ref
pnpm exec vitest run --changed main --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"

# on failure only: one file, full output, stop at first failure
pnpm exec vitest run path/to/failing.test.ts --bail 1
```

`vitest related`, `--changed`, `--silent` and `--bail` are available in the installed
Vitest 2.1.9. Always `2>&1` before the `grep`: the client's noise is on stderr.

### 5.4 Other savings

- **Smaller implementer tasks.** For Single-Agent plans above ~8 steps, run one implementer per
  phase *sequentially* (same plan, fresh context per phase). It keeps single-lane simplicity but
  resets accumulated context — cheaper than one 120-turn agent.
- **Context pack as default input** for implementer, test-writer, security-reviewer (F-13).
- **Distilled rules instead of full skills** (S-1, S-2).
- **One-line verification evidence** in reports (F-7).
- **Reuse reviewer findings in pr-self-review** (F-12).
- **Model routing** (keep): Opus for specreator, planner, first architecture review; Sonnet for
  implementer, test-writer, verifier, security, re-reviews; Haiku for diff splitting.
- **Lower `maxTurns`** for a Multi-Agent task (e.g. 60). A task that needs more is too big and
  should have been split by the planner.

---

## 6. Optimized end-to-end workflow

```mermaid
flowchart TD
  A[specreator R1] -->|Input needed| R[researcher × n, parallel]
  R --> A2[specreator R2: spec in-review]
  A2 --> H1{{Gate A: human review}}
  A2 -. parallel .-> P0[planner feasibility mode]
  P0 -->|Spec feedback| A2
  H1 -->|approved| B[brainstorm, optional]
  B --> P1[planner R1 → R2 resumed]
  H1 -->|approved| P1
  P1 --> H2{{Gate B: human approves plan}}
  H2 --> BL[main session: baseline once, persist artifacts]
  BL --> W[Implementation waves: implementer per lane + test-writer task]
  W --> V1{{Gate C: plan-verifier completeness}}
  V1 -->|MISSING| W
  V1 -->|no MISSING| AR[architecture-reviewer]
  V1 --> SR[security-reviewer]
  AR --> FX[Fix list → implementer / test-writer]
  SR --> FX
  FX --> RR[re-review mode + scoped verifier closure + Spec coverage]
  RR --> D[doc-writer, optional]
  D --> G{{Gate D: pr-self-review reuse mode}}
  G --> PR[gh pr create]
```

| # | Stage | Agent(s) | Input | Output (persisted) | Gate / exit criterion |
|---|---|---|---|---|---|
| 1 | Spec | specreator (+ researcher × n in parallel) | request, design sources, date | `…/Specs/YYYY-MM-DD-<f>.md` (`in-review`) | self-check passed, no `[NEEDS CLARIFICATION]` |
| 1b | Feasibility (parallel with review) | implementation-planner, feasibility mode | `in-review` spec | Spec feedback | none blocking |
| A | Spec approval | human | spec + feedback | `status: approved` | human |
| 2 | Options (optional) | brainstorm | task | chosen option | human picks |
| 3 | Plan | implementation-planner R1 → R2 (resumed; mode passed in) | approved spec | `plan.md`, `ledger.md`, `context-pack.md` | every spec ID incl. NFR in ledger |
| B | Plan approval | human | plan | — | human |
| 4 | Baseline | main session | ledger WC commands | `reports/baseline.md` | recorded |
| 5 | Build | implementer per lane (waves; disjoint files) · test-writer task (Multi-Agent) | plan task + context pack + baseline | `reports/T<n>.md` | typecheck + related tests green per task |
| C | Completeness | plan-verifier | ledger + reports | `reports/verify-1.md` | no MISSING; whole-change + integration lane run once |
| 6 | Review (parallel) | architecture-reviewer · security-reviewer | per-module diffs + context pack | `reports/arch.json`, `reports/sec.json` | — |
| 7 | Fix | implementer (code) · test-writer (test gaps) | `reports/fix-list.md` | updated reports | all fix-list rows closed |
| 8 | Closure | re-review mode (Sonnet) + scoped plan-verifier + Spec coverage | fix diff + fix list | `reports/verify-2.md` | all PASS; human may set spec `implemented` |
| 9 | Docs (optional) | doc-writer | plan + reports | `.md` files | — |
| D | PR gate | pr-self-review (reuse AR/SR if `diff_hash` matches) | branch | verdict | `pass` |

### Single-Agent vs Multi-Agent

| | Single-Agent | Multi-Agent |
|---|---|---|
| Use when | 1 module, ≤ 8 coupled steps | 2+ independent lanes, > 8 steps, large test backlog |
| New tests | implementer, in the step | test-writer task, in the wave after the lane it tests (may share that wave with another lane's implementer) |
| Context control | > 8 steps → one implementer per phase, sequential | one task per lane, `maxTurns` ~60 |
| Parallelism | none in build; reviewers parallel | waves on disjoint files; reviewers parallel |
| Worktree isolation | not needed | only when two parallel tasks build/test the same package |

---

## 7. Action list (ordered by value / effort)

| # | Change | Files | Effort |
|---|---|---|---|
| 1 | Persist plan/ledger/context pack/reports per feature (F-1) | README, implementation-planner.md, implementer.md, plan-verifier.md | S |
| 2 | Test ownership by mode (F-9) + baseline once by the main session + targeted test commands (§5.2–5.3) | README, implementer.md, test-writer.md, implementation-planner.md (Verify = related tests) | S |
| 3 | plan-verifier as completeness gate before reviewers; Spec coverage section (§4, F-2) | README, plan-verifier.md | S |
| 4 | Implementer uses plan's distilled rules, loads full skills on demand; one-line evidence (S-1, F-7) | implementer.md | S |
| 5 | Context pack default for implementer, test-writer, security-reviewer (F-13) | three agent files | S |
| 6 | Planner: accept mode in R1, resume via SendMessage, NFRs in ledger, feasibility mode (F-3–F-5) | implementation-planner.md, README | M |
| 7 | Fix list artifact (F-6) | README, reviewers' re-review input | S |
| 8 | `sdd-workflow` skill as the single workflow contract (S-3) | new skill + agent references | M |
| 9 | pr-self-review reuse mode (F-12) | pr-self-review/SKILL.md (scripts unchanged) | M |
| 10 | `mcp` in implementer/test-writer; brainstorm rename; path-guard hook; RTL overrides into skill (F-8, F-10, F-15, S-4) | several | S–M |

---

## 8. Implementation status (2026-12-13)

| # | Status | Where |
|---|---|---|
| 1 | done — `.claude/work/<feature>/` (reports/diffs git-ignored) | sdd-workflow §2, `.gitignore`, README, planner, implementer, verifier, reviewers |
| 2 | done | sdd-workflow §3–§4, implementer, test-writer, planner (targeted `Verify`, Whole-change only for verifier) |
| 3 | done — `Mode: completeness` / `Mode: closure`, Spec coverage table | plan-verifier, README, spec-writing §3 (`implemented`) |
| 4 | done | implementer (Skills, Verification evidence) |
| 5 | done | implementer, test-writer, security-reviewer |
| 6 | done — mode in round 1, SendMessage resume, NFRs + Spec coverage map, `Mode: feasibility` | implementation-planner, README, spec-writing |
| 7 | done | sdd-workflow §5, both reviewers' re-review mode |
| 8 | done — new skill `sdd-workflow`; `sdd-workflow` and `spec-writing` added to routing.json `not_for_review` (spec-writing was reported as unrouted) | `.claude/skills/sdd-workflow/`, skills README |
| 9 | done — skill text only; `route.py`/`checks.py`/`report.py` unchanged, so the verdict is still computed by `report.py` | pr-self-review SKILL.md step 3 |
| 10 | done: `mcp` in implementer/test-writer, brainstorm rename, RTL overrides moved into the skill. **Not done: F-15 path-guard hook** — a spec-paths guard was deliberately dropped on 2026-12-12 (docs/agent-map/PROMPT.md), so write scopes stay prompt rules. | — |

Found while implementing: plain `npx vitest` in `mcp/` (deps not installed) silently downloads the
latest Vitest (5.x) instead of the pinned 2.1.9. All npm-package commands now use
`npx --no-install vitest`.

## 9. Revision (2026-12-13, later): `/implement` and cheaper models

- `sdd-workflow` was renamed to the manual-only **`/implement`** command (`.claude/skills/implement/`).
  It starts from an approved plan; **specreator** and **implementation-planner** stay independent and
  are run by hand. The agents still cite its reference sections (§5 test ownership, §6 test commands,
  §7 artifacts and Fix list, §8 stage rules).
- **test-writer is paused** in `/implement`: the implementer writes tests in both modes and fixes
  missing-test gaps from the Fix list; the planner no longer creates test-writer tasks.
- **architecture-reviewer runs on Sonnet** (was Opus). plan-verifier was already Sonnet and stays.
- **Lean tier:** ≤ 8 steps, one module, no security-sensitive spots → `/implement` skips the
  architecture/security review, because `/pr-self-review` reviews the same skills on the same diff.
- Re-review in the fix round only for rows that were CRITICAL/HIGH; at most two fix rounds.
