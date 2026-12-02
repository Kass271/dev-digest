---
name: pr-review-fix
description: Propose and apply fixes for the findings in the latest pr-self-review report, with the user's approval, then re-run the review. Use when the user says "fix the review findings", "fix the self-review", "apply the suggested fixes", "unblock my PR" after a blocked self-review, or types /pr-review-fix. Never runs automatically and never runs inside the gate or CI; reviewing is pr-self-review's job.
---

# PR Review Fix

Turns a `pr-self-review` report into concrete, approved code changes, then proves them with a fresh review. The review skill stays read-only and this one never judges its own work: **only a new `/pr-self-review` run can unblock the gate.**

`$S` = `.claude/skills/pr-self-review/scripts`.

## Workflow

### 1. Load a fresh report
```bash
python3 $S/report.py status
```
- `missing` → no report yet: run `/pr-self-review` first, then come back.
- `stale` → files changed since the review: re-run `/pr-self-review` first. Fixing findings against an outdated report risks fixing the wrong lines.
- `pass` or `block` → open the report JSON at the printed `path`, plus the `.md` next to it.

### 2. Plan the fixes
Work through `findings` in severity order: CRITICAL, then HIGH, then MEDIUM. Leave `pre_existing` and `dropped` alone unless the user asks. For each finding, read the code at `file:line` and the cited skill rule, then pick the **smallest change that removes the violation without changing unrelated behaviour**.

Group them:
- **Mechanical** (missing import, i18n key instead of a literal, a missing `workspaceId` filter, an `index.ts` forwarder, a named constant): show all diffs together and ask once: apply all / pick / skip.
- **Design-level** (moving logic between rings, splitting a component, adding a transaction, changing a contract): one at a time. Show the proposed diff, the rule it satisfies, and any risk, and ask before applying.
- **Cannot fix safely** (needs a product decision, a migration on live data, or another team's code): say so and leave it. The user decides whether to accept the risk.

Always cite the finding id (`F-3`, `DET-SHARED-1`) so the user can map each change back to the report.

### 3. Apply only what was approved
- Edit only the files the approved fixes need. Follow the repo rules (CLAUDE.md): both `@devdigest/shared` copies, never edit an applied migration (add a new one), and the right package manager per package.
- For behaviour changes, add or update the test the rubric expects (extracted helpers and components get colocated tests; a tenancy fix gets a cross-workspace test).
- Run the affected package's typecheck and tests after the edits.
- Never touch `baseline.json` or `routing.json`. Never edit or write report files. Never mark findings resolved. Never set `PR_SELF_REVIEW_ACCEPT_RISK`. `Insights.md` files are append-only.

### 4. Re-review (always)
Run `/pr-self-review` again in full. Report what changed: which findings are gone, which remain, and anything new the fixes introduced. If it still blocks, offer another round for the remaining CRITICALs. Don't loop more than twice without asking the user.

## Boundaries
- Not a general refactoring tool: fix the reported findings, nothing more. Mention other improvements you notice; don't make them.
- If a finding looks wrong (a false positive), say so with evidence rather than "fixing" it. The next review decides, and the user can refine `rubric.md` or `baseline.json` deliberately.
