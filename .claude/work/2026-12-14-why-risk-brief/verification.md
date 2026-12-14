# Verification: PR Why + Risk Brief, with Project Context revision 3
Date 2026-12-14 · base 044f52b · committed in e816d8f and 9af7e57 (PR #6) · tier full

## Verdict
plan-verifier closure: **89/98 PASS, 0 PARTIAL, 0 MISSING, 9 UNVERIFIABLE**.
Full ledger: `reports/verify-2.md` (git-ignored).

## Non-PASS rows
| Row | Why |
|---|---|
| V-1 | real model runs: needs a live stack and a paid key |
| V-2, PC-V-9 | demonstrations, manual |
| V-5 | p95 of 20 GETs, manual |
| V-7 | keyboard demonstration, manual |
| V-8 | delivery: not yet committed at verification time; delivered since in PR #6 |
| S14 | docs written after the check (server and client READMEs) |
| C10 | implementer command pipes are not recorded |
| WC | real page load and model runs not done |

## Review
| Finding | Severity | Status |
|---|---|---|
| AR-1 cross-component private import | HIGH | fixed, re-reviewed |
| AR-2 `FilterInput` had no test | HIGH | fixed, re-reviewed |
| AR-3 duplicated blocker count | MEDIUM | fixed, re-reviewed |
| AR-4 duplicated linked-issue parser | MEDIUM | fixed, re-reviewed |
| AR-5 repo read through another module's repository | MEDIUM | fixed, re-reviewed |
| Security review | — | no findings |
| Issue fetch could outlive the generation slot | note | fixed (10 s cap) |

Reviewers saw only the changes on top of 044f52b, not the rest of PR #6. The security
reviewer ran before the fix round (no CRITICAL/HIGH rows, so no re-review).

## Won't fix
- Risk `kind` has no length cap: bounded by output tokens, never rendered.
- At the end of a list, focus moves to the other Move button (a disabled button cannot hold it).
- AC-38 says an 84-line file is collapsed; the limit is 200. Spec text to correct.
- Layout and scroll offset not seen in a browser.
- Outcome line has no `event` key (AC-14 fixes the key set).
- The head SHA refresh also changes PR list status (intended, FR-026).
- Timing tests are sensitive to load.

## For spec §19 (specreator)
Extra failure reasons `config_error`, `internal_error`; issue-ref parser reads 65,536 chars,
not 60,000, and ignores numbers over 9 digits; issue fetch capped at 10 s.

## Test results
| Command | Result |
|---|---|
| server typecheck; unit | pass; 48 files, 512 tests |
| server integration | 110/110 on rerun; `intent.it` (f) failed once, passed alone |
| client typecheck; vitest | pass; 104 files, 447 tests |
| mcp vitest | 17 files, 210 tests |
| `E2E_PG_PORT=5440 ./scripts/e2e.sh` (after fixes) | 8/8 flows |
| `brief.ts` copies; applied migrations | identical; untouched |

## Live runs (isolated stack, real GitHub and OpenRouter; real PR #1, 90 files)
| Check | Result |
|---|---|
| V-1 `z-ai/glm-4.7-flash` | brief stored, `attempts: 1`, 6,586 tokens counted, `tokensIn` 6,606, 39 s |
| V-1 `deepseek/deepseek-v4-flash` | brief stored, `attempts: 1`, 6,586 counted, `tokensIn` 7,277, 8 s |
| AC-13/AC-48 default `openai/gpt-4.1` | 500 `config_error`, previous brief kept |
| V-5 20 reads | p95 28 ms (limit 300) |
| Browser | brief renders; focus click lands on file and line; reload makes no POST; Enter works |

Found live and fixed after the checks above: a long path squeezed the Review focus reason
into a one-word column (`ReviewFocus/styles.ts`). The V-rows marked manual above for V-1 and
V-5 are covered by this table; V-7 was checked for the risk expander and a focus link only.

## Self-review after the fixes
Two `/pr-self-review` rounds over the whole PR: first 0 critical, 2 high, 19 medium; after
`/pr-review-fix` PASS with 0 critical, 0 high, 7 medium.
