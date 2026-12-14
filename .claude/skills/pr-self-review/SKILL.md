---
name: pr-self-review
disable-model-invocation: true
description: Review all local changes (commits ahead of main plus staged, unstaged and untracked files) against this project's own skills before a pull request is opened or merged, and produce a pass/block verdict. UI files get frontend-architecture, React and Next.js rules; backend files get onion-architecture, Fastify, Drizzle and Postgres rules; plus security and the repo's CLAUDE.md rules. Use this skill whenever the user asks to review their changes, self-review, check the branch or diff before a PR, "is this ready for a PR", "review before I push/open/merge", or types /pr-self-review, and always when the pr-self-review gate blocks `gh pr create` or `gh pr merge`. Read-only: it never edits code; fixes are pr-review-fix's job.
---

# PR Self Review

Reviews **everything that would go into the PR**, applies the project skills that match each file, and writes a report whose verdict the `gh pr create` / `gh pr merge` gate and CI enforce. **Read-only:** never edit source files here. To fix findings, the user runs `/pr-review-fix`.

Why the shape below: deterministic checks are cheap and objective, so they run first. Domain reviewers see only their slice, so each skill is applied where it belongs. A verify pass keeps false positives from blocking people. `report.py` computes the verdict, so the model cannot talk its way to a pass.

Scripts live in `.claude/skills/pr-self-review/scripts/` (stdlib Python, run from the repo root). `$S` below means that directory.

## Workflow

### 1. Scope and routing
```bash
python3 $S/route.py            # files → domains → skills; base = merge-base with origin/main
```
Note `domains`, `docs_only`, `large_diff`, `unrouted_skills`, `missing_skills`.
- `file_count == 0` → tell the user there is nothing to review, and stop.
- `unrouted_skills` not empty → say which skills no rule applies, and suggest adding them to `routing.json` (continue anyway).
- `large_diff` → tell the user the size and how many reviewer subagents you will start (one per chunk), then continue.
- `docs_only` → skip step 3. The deterministic checks still run.

### 2. Deterministic checks
```bash
python3 $S/checks.py --run --out .claude/pr-self-review/checks.json
```
This runs the static checks (edited applied migration, one-sided `@devdigest/shared` change, secrets) plus typecheck and hermetic tests for each touched package (pnpm for server/client, npm for reviewer-core/e2e). A `skipped` command (deps not installed) is **not** a pass: say so in the summary. If the user asked for a quick review, drop `--run` and say that typecheck and tests were not run.

### 3. Domain review (parallel subagents)
For each domain in `route.py` output, and each of its `chunks`, start one read-only subagent with `reviewer-prompt.md` filled in: domain, files, base, skills, insights file. Start them **all in one message** so they run in parallel. Domain `other` with only `security` and no code files (configs, skill docs) can be reviewed inline by you instead.

**Reuse mode (SDD workflow).** When this branch went through the `/implement` review stage (full tier), `.claude/work/<feature>/reports/scope.json` records the `diff_hash` of the last architecture-reviewer / security-reviewer round. If that hash equals the `diff_hash` from step 1:
- take the findings JSON of the latest `arch-<n>.md` and `sec-<n>.md` (full review plus re-review results; drop findings re-review confirmed fixed and Fix list rows marked `wontfix` with a reason — list those under `notes`), set each one's `domain` from `routing.json`, and use them as already-reviewed findings in step 4;
- still start the domain subagents, but remove the skills those reviewers covered (`onion-architecture`, `frontend-architecture`, `security`) **only for files that were in that reviewer's diffs** (`scope.json` changed files under `server/`, `client/`, `reviewer-core/`, `mcp/`). Every other file (`.claude/**`, `.github/**`, `scripts/**`, `e2e/**`, root files) keeps its full skill list, and so does every file for a reviewer that was skipped. A domain with no skills left for any of its files is skipped. The remaining skills (e.g. `react-best-practices`, `next-best-practices`, `fastify-best-practices`, `drizzle-orm-patterns`, `zod`) are not covered by any SDD reviewer, so they are still reviewed here.
- say "reuse mode: arch/sec findings from <paths>" in `notes`.

If the hashes differ, or any file is missing, run the normal review. Reuse never skips step 2 (`checks.py`), step 4 (verify) or step 5: `report.py` still recomputes `new_code`, applies the baseline and decides the verdict.

### 4. Verify (you, not the subagents)
Merge the subagents' JSON. For every CRITICAL and HIGH: open the file at the line and confirm the claim against the actual code. Read `rubric.md` again.
- Confirmed → `"verified": true`.
- Not confirmed, or it belongs to a lower severity under the rubric → fix the severity, or set `"verified": false` (dropped, kept in the report for transparency).
- Duplicates across domains → keep one.

Write the draft:
```json
{"domains_reviewed": ["ui", "backend"], "notes": "anything the reader should know",
 "findings": [ {"severity": "...", "domain": "...", "file": "...", "line": 0, "skill": "...", "rule": "...",
                "evidence": "...", "fix": "...", "verified": true} ]}
```
to `.claude/pr-self-review/draft.json`.

### 5. Finalize: verdict and report
```bash
python3 $S/report.py finalize --draft .claude/pr-self-review/draft.json --checks .claude/pr-self-review/checks.json
```
`report.py` recomputes `new_code` from the real diff, applies `baseline.json` (known debt doesn't block unless repeated in new lines), merges the deterministic findings, and decides: **`block` if any CRITICAL is on new code, else `pass`**. It writes `.claude/pr-self-review/<branch>/<head_sha>.json` and `.md`. If it says the checks file is stale, files changed during the review: re-run from step 2.

### 6. Tell the user
Paste the generated `.md` (it is also ready to go into the PR body as the "Self-review" section). Then add:
- **block** → list the blocking ids and suggest `/pr-review-fix`. The gate refuses `gh pr create` / `gh pr merge` until a new review passes.
- **pass** → the PR can be opened. Mention HIGH findings worth fixing first.
- Any new, evidenced problem outside this diff's scope → record it with the `engineering-insights` skill; don't report it as a finding.

## Rules
- Never edit source files, `baseline.json` or `routing.json` during a review. Never write the report JSON by hand: only `report.py finalize` writes it.
- Never set `PR_SELF_REVIEW_ACCEPT_RISK` or otherwise bypass the gate. That override belongs to a person, set in the environment that launches Claude Code. If the user wants to accept a risk, tell them how; don't do it for them.
- Any edit after the review makes it stale. The gate compares `diff_hash`, so re-run instead of reusing an old verdict.
- Severity follows `rubric.md`, not taste. Only CRITICAL blocks.

## Files
| File | Purpose |
|---|---|
| `routing.json` | path globs → domain → skills; insights file per domain; docs-only and size thresholds |
| `rubric.md` | what is CRITICAL / HIGH / MEDIUM |
| `reviewer-prompt.md` | the domain subagent prompt |
| `baseline.json` | known pre-existing issues (from Insights + audit) that don't block |
| `report.schema.json` | the report contract (hook, CI, pr-review-fix) |
| `scripts/common.py` | scope, diff hash, globs, report paths (shared with the gate hook) |
| `scripts/route.py` · `checks.py` · `report.py` | routing · deterministic checks · verdict, render, status |

Gate: `.claude/hooks/pr-self-review-gate.py` (registered in `.claude/settings.json`). CI: `.github/workflows/pr-self-review.yml` runs steps 2 and 5 only (deterministic checks and verdict, no API key); the skill-based review (steps 3–4) is local.
