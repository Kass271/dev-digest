---
name: implement
description: Implement an approved implementation-planner Development Plan end to end — persist the plan, record the test baseline, run the implementer(s), the plan-verifier completeness gate, the architecture and security reviews, the Fix list round and the closure check, then hand over to /pr-self-review. Starts only from a plan you already approved; never runs specreator or the implementation-planner. Also the reference for the workflow agents (artifacts in .claude/work/<feature>/, test ownership, test commands, Fix list format). Run with /implement <feature> [plan path].
disable-model-invocation: true
argument-hint: <feature> [path to an approved plan]
---

# /implement

Takes **one approved Development Plan** and drives it to a PR-ready branch. You are the main session
(orchestrator); every heavy step runs in a subagent. `specreator` and `implementation-planner` are
**not** part of this command: the user runs them manually and starts `/implement` only after
approving the plan.

Arguments: `$ARGUMENTS` → `<feature>` (the spec file stem, e.g. `2026-12-12-pr-run-history`, or
`YYYY-MM-DD-<slug>` for a spec-less fix) and an optional path to the plan.

Sections §1–§4 are the procedure. §5–§8 are the reference the agents read (they cite "implement §n").

## 1. Prepare (main session, cheap)

1. **Plan.** If `.claude/work/<feature>/plan.md` exists, use it. Otherwise take the plan from the
   given path, or from the planner's round-2 output in this conversation, and Write it verbatim to
   `plan.md`; Write its "Verification ledger" section to `ledger.md` and its "Context pack" section
   to `context-pack.md`. No plan anywhere → stop and ask for one. Never write a plan yourself.
2. **Approval check.** Ask the user once: "Implement `<plan title>` (<mode>, <n> steps)?" unless
   they already said the plan is approved in this conversation.
3. **Baseline.** Run the plan's whole-change commands once, summary lines only (§6), and Write
   `reports/baseline.md`: `package · command · result`. Skip the `*.it.test.ts` lane here.
4. **Tier** (decides the review stage, §3): **lean** when the plan has ≤ 8 steps, touches one
   module, and its "Security-sensitive spots" is "None"; otherwise **full**. Tell the user which
   tier and why in one line; they may override.

## 2. Build

Pass **paths, not text**. Each agent gets: `plan.md` + its task/phase IDs, `context-pack.md`,
`reports/baseline.md`, and its report path. Ask each agent to return only the short summary.

- **Single-Agent plan:** one `implementer` per phase, sequentially (`reports/impl-P<n>.md`);
  plans with ≤ 8 steps are one phase.
- **Multi-Agent plan:** run the plan's waves. Tasks of one wave go out in **one message** (they own
  disjoint files). One `implementer` per task (`reports/T<n>.md`). Tasks the plan gives to
  `test-writer` go to the `implementer` of the lane they test instead (§5). Tasks for `doc-writer`
  run after stage 3.
- An implementer returns `blocked` or `partial` → stop and show the user the reason; do not
  improvise around the plan.

## 3. Verify, review, fix

1. **Gate C — completeness.** `plan-verifier` with `Mode: completeness`, `ledger.md`, the reports,
   the spec path if any. Save its final text **in full** to `reports/verify-1.md` (the
   same for every verifier and reviewer report: never a condensed version). Any `MISSING` row → one implementer fix
   round for those rows (as Fix list rows, §7), then re-run only those rows (`Mode: closure`).
2. **Review** — skip entirely in the **lean** tier (`/pr-self-review` in step 5 reviews the same
   skills in full). In the **full** tier:
   - `python3 .claude/skills/pr-self-review/scripts/route.py` → Write `reports/scope.json`
     (`base`, `diff_hash`, changed files);
   - write per-module diffs to `diffs/` (`git diff <base> -- server/ > diffs/diff-server.patch`, …
     `client/`, `reviewer-core/`, `mcp/`, and both `src/vendor/shared/` copies into
     `diff-contracts.patch`), including untracked files via their paths in `scope.json`;
   - `architecture-reviewer` and `security-reviewer` **in one message**, each with the diff paths it
     covers, the changed-file list and `context-pack.md`. Save to `reports/arch-1.md`, `sec-1.md`.
     Skip security-reviewer under the §8 skip rule.
3. **Fix list.** Merge verifier gaps and verified reviewer findings into `reports/fix-list.md` (§7).
   Also give a row to every risk, deviation or "spot to check" note in the implementer and reviewer
   reports, including notes a reviewer marked "not a finding": fix it, or `wontfix` with a reason.
   Decide each row yourself: CRITICAL/HIGH → fix; MEDIUM → fix if the fix is local and small,
   else `wontfix` with a reason. Show the user the list in ≤ 10 lines before fixing anything that
   is not mechanical.
4. **Fix round.** One `implementer` in fix mode with all `implementer` rows (or one per module, in
   one message, when the rows split cleanly). Then **closure**: reviewers in re-review mode only if
   they had CRITICAL/HIGH rows (fix diff + Fix list); `plan-verifier` `Mode: closure` →
   `reports/verify-2.md`. Update `scope.json` with the new `diff_hash` only when **every** reviewer of
   stage 2 has seen the fix diff; if one of them did not re-run, run it in re-review mode first or
   leave the old `diff_hash` (then `/pr-self-review` reviews in full).
   At most two fix rounds; after that, stop and report what is still open.

## 4. Hand-over

1. Optional `doc-writer` when the plan has doc tasks. Then Write
   `.claude/work/<feature>/verification.md` (tracked, ≤ 60 lines): verifier verdict and every
   non-PASS row, review findings with their final status, test command results.
   Last, if the only changes since the last `scope.json` are documentation (`docs/**`, `**/Docs/**`,
   `**/Specs/**`, `**/README.md`, `.claude/work/**`), rewrite it (`route.py` →
   `reports/scope.json`) so `/pr-self-review` can still reuse the review round. If anything else
   changed, including other `*.md` (agents, skills, prompts, `CLAUDE.md`, `AGENTS.md`), leave it.
2. Tell the user, in ≤ 15 lines: status per stage, Spec coverage result (all PASS → they may set the
   spec `implemented`), open `wontfix` rows, and the next step: `/pr-self-review` (it reuses the
   review round when `diff_hash` still matches). Never commit, push or open a PR from this command.

## 5. Test ownership

**test-writer is paused** (token budget). The implementer owns tests in both modes:

| | Single-Agent | Multi-Agent |
|---|---|---|
| New tests | `implementer`, inside the step (test first where practical) | the `implementer` of the lane, in the same task |
| Existing tests broken by an **intended** change | `implementer` | `implementer` (listed under Deviations) |
| Test gaps found by plan-verifier | `implementer`, via the Fix list | `implementer`, via the Fix list |

To re-enable test-writer later: give it the plan's test tasks and the Fix list's test rows again.

## 6. Test commands (who runs what)

| Run | Owner | Command shape |
|---|---|---|
| Baseline (every touched package: tests + typecheck) | main session, once (§1) | the plan's Whole-change commands without `*.it.test.ts` → `reports/baseline.md` |
| Per step | implementer | typecheck of the package + `vitest related <changed source files> --run` |
| Lane / phase checkpoint | implementer, once per task or phase | typecheck + `vitest run --changed <base>` |
| Whole-change incl. `*.it.test.ts` (Docker) | **plan-verifier only** (gate C) | the plan's Whole-change commands |
| Final | `/pr-self-review` → `checks.py` | automatic |

Nobody else runs a full package suite. An agent that gets no baseline file runs the baseline
itself, once.

Output discipline (always):

```sh
# per step — server unit lane shown; client: drop --exclude; reviewer-core/mcp: npx --no-install vitest …
cd server && pnpm exec vitest related src/modules/x/x.service.ts --run --exclude '**/*.it.test.ts' --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"
cd server && pnpm typecheck 2>&1 | tail -20      # tsc prints nothing on success

# checkpoint
cd client && pnpm exec vitest run --changed main --silent 2>&1 | grep -E "Test Files|Tests |FAIL|Error"

# only after a failure: that one file, full output, stop at the first failure
cd client && pnpm exec vitest run src/path/Thing.test.tsx --bail 1
```

- `2>&1` before the `grep`: the client's React `act()` and chart warnings go to stderr.
- `related` needs **source** paths; for a new test file run it directly (`vitest run <file>`).
- `pnpm` for `server`, `client`; `npm` for `reviewer-core`, `e2e`, `mcp` (own lockfiles). In the
  npm packages call Vitest as `npx --no-install vitest …`: plain `npx vitest` silently downloads
  the latest Vitest when the package's deps are not installed. If it is missing, run `npm ci` in
  that package (for `mcp` this also builds `dist/`), or report it.
- Vitest 2.1.9 (the version every package pins) supports `related`, `--changed`, `--silent`, `--bail`.

## 7. Artifacts and Fix list

```
.claude/work/<feature>/
  plan.md  ledger.md  context-pack.md        # tracked
  verification.md                            # tracked, written at hand-over (§4)
  reports/   # git-ignored: baseline.md, impl-P<n>.md | T<n>.md, verify-1.md, scope.json,
             #   arch-1.md, sec-1.md, fix-list.md, verify-2.md, arch-2.md, sec-2.md
  diffs/     # git-ignored: diff-server.patch, diff-client.patch, diff-core.patch, diff-mcp.patch, diff-contracts.patch
```

Planner, verifier and reviewers are read-only and only return text; the main session writes their
output to these paths. A new chat continues from the paths alone.

Fix list (`reports/fix-list.md`):

```
| ID | Source | Severity | file:line | Problem | Fix | Owner | Status |
|----|--------|----------|-----------|---------|-----|-------|--------|
| FX-1 | PV:AC-3 | — | server/src/modules/x/x.service.ts:42 | AC-3 edge case not handled | … | implementer | open |
| FX-2 | AR-1 | HIGH | … | … | … | implementer | open |
| FX-3 | SR-2 | CRITICAL | … | … | … | implementer | open |
| FX-4 | PV:AC-5 | — | — | no test for AC-5 | add test | implementer | open |
| FX-5 | AR-3 | MEDIUM | … | … | won't fix: <reason> | — | wontfix |
```

Sources: `PV` plan-verifier row, `AR` / `SR` reviewer finding index. The implementer sets nothing
in the file; the main session marks rows `done` from its report. Re-review mode gets this file plus
the fix diff; plan-verifier closure re-checks the ledger rows named in `Source`.

## 8. Rules for the stages

- **Security-reviewer skip rule:** only when the plan's "Security-sensitive spots" is "None" **and**
  the diff touches none of `server/src/modules/**`, `server/src/adapters/**`,
  `server/src/prompts/**`, `reviewer-core/src/**`, `mcp/src/**`, or client code that renders PR
  or model text.
- **Models:** every agent in this command runs on Sonnet (implementer, plan-verifier,
  architecture-reviewer, security-reviewer). Use Haiku via the Agent tool's `model` override only
  for mechanical helpers (none are required). Never upgrade an agent to Opus from here.
- **Token rules:** pass paths, not pasted text; agents return summaries ≤ 40 lines and write full
  reports to `reports/`; read a full report only when a summary says something failed. Implementers
  apply the plan's distilled rules (≤ 3 per step) and load a whole skill only when needed. The
  Context pack replaces full `Insights.md` and skill reads for every agent here. Reports carry
  `command → result` one-liners, not output tails.
- **Never:** run specreator or implementation-planner, edit a spec or the plan, commit, push, open
  a PR, apply a migration, or set `PR_SELF_REVIEW_ACCEPT_RISK`.
