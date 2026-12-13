# Verification: Onboarding Tour (2026-12-13)
Tier: full. Stages: build (6 tasks), gate C, architecture + security review, one fix round, closure, docs.

## Verifier verdict (closure)
68/78 PASS · 1 PARTIAL · 8 UNVERIFIABLE · 1 DEFERRED (S13, done afterwards) · 0 MISSING.
Non-PASS rows:
- WC PARTIAL: e2e hermetic and real page load not run; the full `.it` lane ran at gate C only (not after the fix round).
- AC-30 UNVERIFIABLE: run `cd e2e && npm run e2e:hermetic`.
- V-1, V-5, V-6, V-7, V-8, V-9 UNVERIFIABLE: manual measurements, demonstrations, log inspection.
- C10 UNVERIFIABLE: process rule.

## Test results
- server unit: 455/455 (baseline 396) · `onboarding.it.test.ts`: 10/10 · typecheck ok
- server full `.it` lane at gate C: 92/93; `skills.it.test.ts` failed once, 12/12 on rerun (untouched file)
- client: 351/351 (baseline 314) · typecheck ok
- shared contract copies identical; old sync copy gone from `client/messages/`

## Review findings
| ID | Severity | Finding | Status |
|----|----------|---------|--------|
| FX-1 | HIGH (security) | text after `#` in a run step was unchecked and copied to the clipboard | fixed, re-reviewed |
| FX-2 | HIGH (architecture) | module composed its own dependencies from Container | fixed, re-reviewed |
| FX-3 | MEDIUM (security) | in-clone symlink (README.md -> .env) was sent to the model | fixed, re-reviewed |
| FX-4..7 | gaps | missing/flaky tests, `README.md/` counted as a file | fixed |
| FX-8..10 | MEDIUM | client placement (URL helper, shared files, UI-kit test import) | fixed |
| FX-11 | MEDIUM | route-only constants in `src/lib` | wontfix: plan S8 places them there |
| FX-12..14 | LOW | substring grounding, client UX defaults, minor server choices | wontfix: spec or repo convention |
| FX-15 | — | AC-7 asks 4 scopes, `MAX_FIRST_TASKS` is 3 | wontfix: spec wording |
| FX-16 | MEDIUM (security) | zsh without `interactive_comments` passes comment words as arguments | wontfix: needs a spec decision (AC-6 keeps comments) |

## Spec follow-ups (for specreator, before `implemented`)
- §3 / FR-009: the code is stricter than the spec (comment character allowlist, trailing backslash, unbalanced quotes).
- FX-16 decision; AC-7 wording; V-4 names the old contract file.

Note: the reviewers covered the diff against `28cb6f5` only, not the earlier unmerged commits on this branch.
