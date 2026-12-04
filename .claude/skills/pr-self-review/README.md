# pr-self-review (+ pr-review-fix)

Reviews every local change against the project's own skills before a PR is opened, and blocks opening or merging while a **CRITICAL finding on new code** stands.

```
gh pr create / gh pr merge (Claude) ──► PreToolUse gate ──► fresh pass report? ── no ──► blocked: run /pr-self-review
                                                            │ yes
PR on GitHub ──► .github/workflows/pr-self-review.yml (keyless: deterministic checks) ──► required check
/pr-review-fix ──► proposes fixes from the report ──► you approve ──► /pr-self-review again
```

| Piece | Where | Role |
|---|---|---|
| Review skill (read-only) | `.claude/skills/pr-self-review/SKILL.md` | scope → deterministic checks → per-domain reviewers → verify → verdict |
| Fix skill (manual) | `.claude/skills/pr-review-fix/SKILL.md` | approved fixes, then always re-review |
| Routing | `routing.json` | which skills apply to which paths (UI vs backend vs DB vs core) |
| Severity | `rubric.md` | only CRITICAL blocks |
| Known debt | `baseline.json` | pre-existing issues that don't block (unless repeated in new lines) |
| Scripts | `scripts/` | `route.py`, `checks.py`, `report.py`, `common.py` (stdlib Python, shared by skill, hook and CI) |
| Local gate | `.claude/hooks/pr-self-review-gate.py` + `.claude/settings.json` | blocks Claude's `gh pr create` / `gh pr merge` |
| CI gate | `.github/workflows/pr-self-review.yml` | keyless merge block on the deterministic checks (typecheck, tests, migrations, shared contracts, secrets), once required. The skill-based AI review runs locally only. |

Reports go to `.claude/pr-self-review/<branch>/<head_sha>.{json,md}` (gitignored). A report is valid only for the exact diff it was made from (`diff_hash`). Any edit or commit makes it stale.

## One-time setup (a person, on GitHub)
1. **Branch protection on `main`:** Settings → Branches → add a rule for `main` → "Require status checks to pass" → select **`pr-self-review / self-review`** (it appears after the workflow has run once), plus your existing CI checks. Until this is on, the CI check only advises.
2. **No API key needed.** CI runs only the deterministic checks. The AI review is local (`/pr-self-review`, enforced for Claude by the gate hook), by decision, so no secret is stored in the repo. To add AI review in CI later, add an `anthropics/claude-code-action` step that writes the draft before "Verdict".

## Daily use
- `/pr-self-review` before opening a PR. The gate runs it for you if you forget: `gh pr create` is refused until a fresh report passes.
- Blocked → `/pr-review-fix` (or fix by hand) → `/pr-self-review`.
- **Accepting a risk** (a person only): start Claude Code with `PR_SELF_REVIEW_ACCEPT_RISK="reason"` in the environment. The gate logs each use in `.claude/pr-self-review/<branch>/overrides.log`; mention the reason in the PR. CI has no override: fix the check, or an admin bypasses branch protection on GitHub.

## Maintaining
- **New skill?** Add a rule to `routing.json`, or the report warns "unrouted skills".
- **Debt fixed?** Remove its `baseline.json` entry so regressions block again.
- **False positives?** Tighten `rubric.md`, then re-run the evals (`evals/`, skill-creator format; `claude plugin eval .` from this directory).
- CI uses the rules from the **base** branch, so changes to these files take effect for PRs opened after they merge.
