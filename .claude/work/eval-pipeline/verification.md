# Verification — eval-pipeline (spec `specs/eval-pipeline.md` rev 2, approved)
Branch `demo/unit-testing-drop-rules`, base `d679dc4` (main), 2026-12-20. Multi-Agent, full tier.

## Stages
| Stage | Result |
|---|---|
| Build waves 1–5 (T1, T2, T2b, T3, T3b, T6, T4a, T5, T4b, T7) | done; reports in `reports/` |
| Gate C completeness (`reports/verify-1.md`) | 38/45 PASS, 0 MISSING; rest pending or unverifiable by the verifier's sandbox |
| Architecture review (`reports/arch-1.md`) | 3 MEDIUM → fixed (FX-1..FX-3) |
| Security review (`reports/sec-1.md`) | 1 MEDIUM → fixed (FX-4); tenancy, untrusted input, logs, bounds, SSRF, client sinks, availability clean |
| Fix round 1 + closure (`reports/verify-2.md`) | FX-1..FX-4 PASS; no re-review needed (no CRITICAL/HIGH) |
| T9 docs (S22) | done: server/README.md, client/README.md, TESTING.md, evals/README.md |
| U1 user stop ("removed" series) | done by user: `evals/results/repeat-removed.json`; comment rule 0% in all 3 cases |
| T8 restore (S21, `reports/T8.md`) | done: `git diff 51088ca^ -- .claude/skills/unit-testing/SKILL.md` empty; `eval:quality` only the pre-existing failure |

## Verifier rows not PASS
- V-2 / NFR-013: `pnpm verify:l06` 8 files / 74 tests, 4.0 s with Docker running (main session); Docker-stopped not measured (FX-12, user).
- V-8 / V-15 / S20: verifier sandbox blocked `python3`; main session ran `py_compile` (ok), the `git status` pass-through (exit 0) and the settings print (3 hooks in order).
- WC: `pnpm eval:quality` fails exactly as in the baseline (pre-existing YAML error in `.claude/skills/pr-self-review/SKILL.md:4`), no new failure.
- V-10 docs part: done in T9; PR description pending (user).
- V-11 / V-12 / V-13: manual keyboard pass, i18n of the nav label (inline by existing pattern, FX-11), dev-log inspection — user demonstration.
- Pending user demonstrations (spec D-8): V-1, V-3 (sensitivity test), V-4, V-5, V-6, V-7 (gate deny on push), V-9 (removed vs restored series), V-14.
- FR-062..FR-064 (V-9), user-run, Haiku 4.5, 3 trials each, `pnpm eval:delta removed-v2 restored-v2`:
  cases passing removed → restored: isReviewStale 0→67%, release-notes 0→67%, classifyFinding 33→67%, formatDuration 0→33%;
  comment rule 0% in every case when removed; Zod-valid fixtures 33→67%. First series (`removed`/`restored`) discarded:
  3 prompts asked to write a file in a no-tool session, so runs ended with no code; fixed by a reply-in-one-code-block sentence.

## Review findings — final status
| ID | Finding | Status |
|---|---|---|
| AR-1 | Cross-route import of CompareRunsLoader | fixed (moved to `components/eval/`) |
| AR-2 | run-service depended on concrete repository class | fixed (`EvalRunReadStore` port, `run-queries.ts`) |
| AR-3 | Duplicate path normaliser | fixed (`normalizePath` only) |
| SR-1 | Gate missed `/usr/bin/git push`, quoted `-C` | fixed (+2 tests); `$GIT push` forms documented out of scope |

## Wontfix rows (fix-list.md)
FX-5 no eval-side per-case timeout (FR-028 only classifies provider timeouts) · FX-6 extra 422 `pr_meta_too_long` · FX-7 sparkline=recall, alert lists all changed metrics, null cost rule · FX-8 AC-17 via foreign ids only (single-workspace context) · FX-9 422 for bad `days`, `no_eval_cases` for empty ids · FX-10 native checkbox/button (kit lacks `disabled`) · FX-11 inline nav label · FX-12 Docker-stopped timing (user) · FX-13 pre-existing `intent.it` (f2) flake.

## Test commands (last run)
- server: typecheck clean; unit 55 files / 587 tests pass; eval `.it` 3 files / 24 tests pass (testcontainers); full `.it` lane 18/19 files with the known `intent.it` (f2) flake, passing alone.
- client: typecheck clean; full suite 118 files / 518 tests (verify-1); eval areas 16 files / 92 tests after fixes.
- evals: typecheck clean; `vitest run src/` 3 files / 14 tests.
- `cmp` server/client `contracts/eval.ts` → identical. Migration `0016_round_thunderbird.sql` generated, not applied.

## Hand-over notes
- Apply the migration yourself: `cd server && pnpm db:migrate`, then `pnpm db:seed` for the 10 Security Reviewer cases.
- Before committing: `git add server/package.json && git diff --cached server/package.json | grep verify:l06`.
- The pre-push gate is registered: Claude's `git push` on this branch runs `verify:l06` first.
- `scope.json` keeps the pre-fix `diff_hash`; `/pr-self-review` will review in full.
