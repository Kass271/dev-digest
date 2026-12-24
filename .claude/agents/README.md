# Agents

Project subagents for DevDigest. Claude delegates to them by their `description`, or you call one by name ("use the implementation-planner agent …") or with `@<name>`.

| Agent | Responsibility | Tools | Model | Input | Output | File |
|---|---|---|---|---|---|---|
| brainstorm | Ideation before planning: 3–5 different options (Best-of-N), scorecard, recommendation; read-only | Read, Grep, Glob, WebSearch, WebFetch | opus | task or problem, optional ruled-in/out options | Brainstorm (options + scorecard + recommendation) | [brainstorm.md](brainstorm.md) |
| researcher | Repository and external research, read-only (Bash limited by the `readonly-bash` hook) | Read, Grep, Glob, Bash, WebSearch, WebFetch, AskUserQuestion | sonnet | research question | research report | [researcher.md](researcher.md) |
| implementation-planner | Approved spec / requirements → round 1 Analysis & questions (clarifications, challenges, recommendations, spec feedback, execution-mode choice unless given) → round 2 (resumed) Development Plan adapted to Multi-Agent or Single-Agent mode; feasibility mode on an `in-review` spec; never writes specs; read-only | Read, Grep, Glob | opus | approved spec or task, optional execution mode; round 2: answers; or `in-review` spec + `Mode: feasibility` | Analysis & questions, then Development Plan + Verification ledger (with Spec coverage map) + Context pack | [implementation-planner.md](implementation-planner.md) |
| implementer | Executes an approved plan (or Fix list rows); typecheck + related tests only; new tests only in Single-Agent mode | Read, Grep, Glob, Edit, Write, Bash, Skill | sonnet | `plan.md` + task/phase, Context pack, baseline, report path; or Fix list rows | Implementation report (file + short summary) | [implementer.md](implementer.md) |
| test-writer | **Paused in `/implement`** (token budget; the implementer owns tests). Writes and runs client / server / reviewer-core / mcp tests when called by name; runs only its own and related tests; edits test files only | Read, Grep, Glob, Edit, Write, Bash, Skill | sonnet | plan test task + lane report(s), Fix list test rows, or named targets; Context pack, baseline | Test report | [test-writer.md](test-writer.md) |
| architecture-reviewer | Architecture review of a diff (onion layering, reviewer-core purity, client placement); technically read-only | Read, Grep, Glob | sonnet | base ref + changed files + diff file path(s) (one or per module), optional Context pack; re-review mode: fix diff + prior findings | findings JSON (reviewer-prompt schema) | [architecture-reviewer.md](architecture-reviewer.md) |
| security-reviewer | Security review of a diff (tenancy, untrusted PR content → prompts, injection, secrets/logs, SSRF, XSS); source → sink evidence; technically read-only | Read, Grep, Glob | sonnet | base ref + changed files + diff file path(s), optional architecture-reviewer security hand-off; re-review mode: fix diff + prior findings | findings JSON (reviewer-prompt schema + source/sink) | [security-reviewer.md](security-reviewer.md) |
| plan-verifier | Completeness gate after the build (the one whole-change test run) and scoped closure after fixes; checks every plan item + Spec coverage; Bash limited by the `readonly-bash` hook | Read, Grep, Glob, Bash | sonnet | Mode, Verification ledger (or plan) + reports; closure: + Fix list + verify-1 | PASS/PARTIAL/MISSING ledger with file:line evidence + Spec coverage | [plan-verifier.md](plan-verifier.md) |
| doc-writer | Documents implemented features as Markdown with Mermaid diagrams in Docs/ or README; never writes specs; edits `.md` only | Read, Grep, Glob, Edit, Write, Skill | sonnet | plan / report / materials + feature name | Doc report | [doc-writer.md](doc-writer.md) |
| refactor-planner | Refactoring goal → Refactor Plan: characterization tests first, then behaviour-preserving steps; read-only | Read, Grep, Glob | opus | refactoring goal (often an Insights entry or review finding) | Refactor Plan + Verification ledger | [refactor-planner.md](refactor-planner.md) |
| refactor-implementer | Executes a Refactor Plan: characterization tests green on unchanged code, then refactors under green; no behaviour change | Read, Grep, Glob, Edit, Write, Bash, Skill | sonnet | approved Refactor Plan, optional report path | Refactor report | [refactor-implementer.md](refactor-implementer.md) |
| specreator | SDD specs: analyses requirements, the user's design sources (text, Figma, code, repositories) and the code; requests parallel research and asks blocking questions upfront, then writes one spec per feature (`<module>/Specs/` for one module, `docs/specs/` for cross-module) with non-blocking questions, assumptions and proposals inline, sources → goals → requirements → verification traced, NFRs and a mandatory final self-check; reads only the touched modules' `Insights.md`; writes only its own spec `.md` files and never sets `approved` (prompt rules) | Read, Grep, Glob, Write, Edit, WebSearch, WebFetch | opus | feature request + criteria + design sources + today's date; then answers to blocking questions, researcher reports, or review comments | Input needed block (research requests + blocking questions), or the spec file (draft → in-review) + Spec report with self-check result | [specreator.md](specreator.md) |

Only `tools` and the agent-scoped `readonly-bash` hook (researcher, plan-verifier) are enforced; every other restriction in these prompts is a prompt rule.

## Plugins from kass-market

`.claude/settings.json` also enables `sdd-engineering` and the three plugins it needs from the
[kass-market](https://github.com/Kass271/kass-market) marketplace, channel `stable`. They are general
versions of the agents above, and their names have a prefix, so both sets work side by side:

| Want | Use |
|---|---|
| DevDigest's own workflow (this repo's rules, `routing.json`) | `implementer`, `/implement`, … |
| The general workflow from the marketplace | `sdd-engineering:implementer`, `/sdd-engineering:run`, … |

- **First time on a computer:** trust the folder in Claude Code, then run
  `claude plugin install sdd-engineering@kass-market --scope project`.
- **Versions in use:** `claude plugin list --json`.
- **Updates:** `autoUpdate` is on, so Claude Code looks for a new version within ten minutes of the first
  message of a session; `/reload-plugins` or a restart loads it. By hand:
  `claude plugin marketplace update kass-market`, then
  `claude plugin update sdd-engineering@kass-market --scope project`.

## Sources

- [S1] Claude Code Docs: Best practices — https://code.claude.com/docs/en/best-practices (used by: implementation-planner, implementer, plan-verifier, test-writer)
- [S2] Claude Code Docs: Subagents — https://code.claude.com/docs/en/sub-agents (used by: all agents)
- [S3] Building effective agents — https://www.anthropic.com/engineering/building-effective-agents (used by: plan-verifier)
- [S4] Claude Code Docs: Code review (local) — https://code.claude.com/docs/en/code-review-local (used by: architecture-reviewer, plan-verifier)
- [S5] Claude Code Docs: Customize code review — https://code.claude.com/docs/en/code-review-customize (used by: architecture-reviewer)
- [S6] Testing Library: Guiding principles — https://testing-library.com/docs/guiding-principles (used by: test-writer)
- [S7] Testing Library: Query priority — https://testing-library.com/docs/queries/about#priority (used by: test-writer)
- [S8] Fastify: Testing guide — https://fastify.dev/docs/latest/Guides/Testing/ (used by: test-writer)
- [S9] Vitest: Mocking — https://vitest.dev/guide/mocking (used by: test-writer; v5 docs, the repo uses Vitest 2)
- [S10] Diátaxis — https://diataxis.fr/ (used by: doc-writer)
- [S11] Write the Docs: Docs as code — https://www.writethedocs.org/guide/docs-as-code/ (used by: doc-writer)
- [S12] GitHub Docs: Creating diagrams (Mermaid) — https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams (used by: doc-writer)
- Claude Code Docs: Skills — https://code.claude.com/docs/en/skills (used by: implementation-planner, implementer)
- Equipping agents for the real world with Agent Skills — https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills (used by: implementation-planner, implementer)

## Flow

Three independent parts. You run the first two by hand; `/implement` runs the third.

**A. Spec — manual.** **specreator** round 1 → Input needed block (if any): the main session runs one **researcher** per `RQ-n` in parallel and relays the blocking questions → you answer → the main session resumes the same specreator (SendMessage) → spec `in-review` after the mandatory self-check. You set `status: approved` by hand. Spec format: [spec-writing skill](../skills/spec-writing/SKILL.md). Optional while you review: the **implementation-planner** in `Mode: feasibility` on the `in-review` spec; its Spec feedback goes back to specreator.

**B. Plan — manual.** Optional **brainstorm** first, when the task has several reasonable solutions. Then the **implementation-planner** on the approved spec (+ `Execution mode` if you already chose) → round 1 Analysis & questions → you answer → round 2 as a **resume** of the same planner (SendMessage) → Development Plan. You approve it. Spec feedback goes to **specreator**, never into the plan.

**C. Build to PR-ready — `/implement <feature> [plan path]`** ([implement skill](../skills/implement/SKILL.md)):

1. Saves the plan, Verification ledger and Context pack to `.claude/work/<feature>/` (if not already there), records the test baseline once, and picks the tier: **lean** (≤ 8 steps, one module, no security-sensitive spots) or **full**.
2. **Build:** Single-Agent → one **implementer** per phase (sequential); Multi-Agent → the plan's waves, one **implementer** per task (parallel tasks own disjoint files). Implementers write the tests too (test-writer is paused) and run only typecheck + related tests.
3. **Completeness gate:** **plan-verifier** `Mode: completeness` — the one whole-change test run. `MISSING` rows are fixed before any review.
4. **Review (full tier only), in parallel:** **architecture-reviewer** and **security-reviewer** on the per-module diffs + Context pack. Lean tier skips this; `/pr-self-review` reviews the same skills.
5. **Fix list → implementer** fix round → **closure**: re-review only for CRITICAL/HIGH rows, **plan-verifier** `Mode: closure` with Spec coverage (all PASS → you may set the spec `implemented`). At most two fix rounds.
6. Optional **doc-writer**; then it hands over. You run `/pr-self-review` (reuse mode takes the review round when `diff_hash` matches) and open the PR.

**D. Retrospective — manual, optional.** After any multi-agent run you may type `/workflow-retro [deep] [label]` ([workflow-retro skill](../skills/workflow-retro/SKILL.md)): tokens per agent, execution order, performance, duplication, gaps, proposals; results in chat and in `docs/retro/ledger/`. No step above starts it.

### Refactoring branch

Separate from the feature flow, for "make this safe to change" work (often an `Insights.md` entry or an architecture finding):

1. goal → **refactor-planner** → Refactor Plan (Phase A characterization tests, Phase B behaviour-preserving steps)
2. user approves → **refactor-implementer** → characterization tests green on the unchanged code, then each step under green → Refactor report
3. **architecture-reviewer** on the diff; **plan-verifier** with the Refactor Plan's ledger. A behaviour oddity found on the way becomes its own feature/fix task, never part of the refactor.

### Token budget rules

Details in [implement §6–§8](../skills/implement/SKILL.md). In short:

- **Artifacts:** plan, Verification ledger (≤ 8 KB) and Context pack (≤ 3 KB) live in `.claude/work/<feature>/`, not the scratchpad, so they survive a new chat. Agents get paths, write long reports to `reports/`, and return short summaries.
- **Tests:** baseline once (main session); per step typecheck + `vitest related`; per task/phase `--changed`; whole-change suites only in plan-verifier's completeness run and `/pr-self-review`. Output `--silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"`; full output only for one failing file.
- **One test owner:** the implementer (test-writer paused).
- **Review once:** the lean tier skips the SDD reviewers because `/pr-self-review` reviews the same skills; in the full tier `/pr-self-review` reuse mode skips the skills the SDD reviewers already applied to the same `diff_hash`.
- **Skills and Insights:** implementers apply the plan's ≤ 3 distilled rules per step and load a whole skill only when needed; the Context pack replaces full `Insights.md` reads for every agent after the planner.
- **Diffs:** written once per round, split per module (`diff-server`, `diff-client`, `diff-core`, `diff-mcp`, `diff-contracts`) into `diffs/`. Each reviewer reads only the modules it covers.
- **Models:** Opus only where you invoke it by hand: specreator, implementation-planner, brainstorm, refactor-planner. Everything `/implement` runs is Sonnet: implementer, plan-verifier, architecture-reviewer, security-reviewer, re-reviews. Haiku only for mechanical helpers.
- **Evidence:** reports carry `command → result` one-liners; every verifier row carries implementation and test file:line, so nobody re-collects evidence.

## Names used in course material
| Course name | Here |
|---|---|
| `spec-creator` | `specreator` agent |
| `planner` (renamed) | `implementation-planner` agent |
| `run-plan` | `/implement` skill |
