# Verification: Onboarding Tour (2026-12-13)
Tier: full. Stages: build (6 tasks), gate C, architecture + security review, one fix round, closure, docs.

## Verifier verdict (closure, after fix round 1; before the self-review fixes)
68/78 PASS · 1 PARTIAL · 8 UNVERIFIABLE · 1 DEFERRED (S13, done afterwards) · 0 MISSING.
Non-PASS rows:
- WC PARTIAL: e2e hermetic and real page load not run; the full `.it` lane ran at gate C only (not after the fix round).
- AC-30 UNVERIFIABLE: run `cd e2e && npm run e2e:hermetic`.
- V-1, V-5, V-6, V-7, V-8, V-9 UNVERIFIABLE: manual measurements, demonstrations, log inspection.
- C10 UNVERIFIABLE: process rule.

## Test results (latest, at commit 643bafb)
- server unit: 457/457 (baseline 396) · typecheck ok
- client: 370/370 (baseline 314) · typecheck ok · reviewer-core: 90/90 · typecheck ok
- Project Context + onboarding tests, `.it` included: 9 files, 113/113
- server full `.it` lane: run at gate C only (92/93; `skills.it.test.ts` failed once, 12/12 on rerun, untouched file)
- shared contract copies identical; old sync copy gone from `client/messages/`
- not run: e2e hermetic, real page load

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

## Self-review rounds (`/pr-self-review`, after the hand-over)
| Round | Critical / High / Medium | Outcome |
|---|---|---|
| 1 | 0 / 1 / 8 | all nine fixed (untested hook, stale tour state, ignored LLM timeout, Project Context error and performance items, drawer keyboard, ContextTab split, test mocks) |
| 2 | 0 / 1 / 4 (+1 pre-existing) | fixed: Escape closing the whole drawer, raw error in the run log, `__pycache__` not ignored |
| 3, commit `643bafb` | 0 / 0 / 4 | PASS; the four MEDIUM stay open |

Open: failed Generate can show the load-error title; token total understated when skill queries fail; two review-coverage gaps in the SDD skills (reuse mode, `scope.json` rewrite); zsh comment arguments (FX-16); duplicated LLM error classification; error log without reqId; `useContextDraft` untested.
Behaviour changes from the fixes: the 20 s intent timeout is now enforced on OpenRouter; Escape closes every Drawer.
The plan-verifier was not re-run after the self-review fixes; the reports below describe the code before them.

## First real run (demo recording, 2026-12-13)
- Found: the tour could not generate with the default model. `deepseek/deepseek-v4-flash` spent all 3,000 output tokens on reasoning and returned no content (502 `invalid_output`). Every stubbed test passed.
- Fixed: the tour request now turns reasoning off (`StructuredRequest.reasoning: 'off'`, sent only to OpenRouter). reviewer-core 91/91.
- Re-run: generated in 11 s, 1,284 output tokens, 2 ungrounded run steps dropped. Page, all five sections and Project Context recorded in `docs/demos/onboarding-tour/v1/`.
- This covers the real-page-load check; `e2e:hermetic` is still not run.

## Appendix A: plan-verifier, gate C (full report)

### Plan verification: Onboarding Tour (Onboarding Generator)

#### Verdict
gaps found — 64/78 PASS (5 PARTIAL, 8 UNVERIFIABLE, 1 DEFERRED (S13), 0 MISSING)

#### Ledger (78 items)
Paths: `svc/` = server/src/modules/onboarding/, `T/` = server/test/, `C/` = client/src/app/repos/[repoId]/onboarding-tour/_components/. `it` = T/onboarding.it.test.ts, `st` = T/onboarding-service.test.ts, `ht` = T/onboarding-helpers.test.ts, `vt` = C/OnboardingTourView/OnboardingTourView.test.tsx.

| ID | Item | Implementation · test evidence | Verdict |
|---|---|---|---|
| AC-1 | one call, five sections, stored | svc/service.ts:147,318 · it:120 | PASS |
| AC-2 | rank order, notes for sent paths only | svc/helpers.ts:36,70 · ht:38,74; st:168. **Missing:** no test feeds `x.test.ts`, so "x.test.ts is absent" is not exercised. It rests on `isJunkPath` (server/src/modules/repo-intel/service.ts:650,730), which no test covers for this | PARTIAL |
| AC-3 | critical files flattened, unfiltered | svc/helpers.ts:52 · ht:56 | PASS |
| AC-4 | inputs bounded, no .env, unsafe paths dropped | svc/helpers.ts:116, service.ts:261 · ht:97,115; st:264. **Missing:** (1) `resolveContained` (server/src/platform/contained-read.ts:39) checks only the realpath position, so a committed `README.md -> .env` or `package.json -> .env` symlink is read and sent. This contradicts EC-24 and NFR-006, and T4 flagged it. (2) No test puts `.env.example` in the clone (st writes `.env` only) | PARTIAL |
| AC-5 | untrusted delimiters neutralised | svc/prompt.ts; server/src/prompts/onboarding.system.md · T/onboarding-prompt.test.ts:39 | PASS |
| AC-6 | grounded steps only, never cut | svc/helpers.ts:161,205,218 · ht:163; st:194. **Missing:** the case "`deploy` declared after the 2,000-char cut" is not exercised. st puts `deploy` under `scripts2`, and the ht fixture has no `deploy`, so both would pass without the cut. The code does pass the bounded excerpt (service.ts:335 onward) | PARTIAL |
| AC-7 | scope exists and ≤ 300, else null | svc/helpers.ts:244, service.ts:335; contained-read.ts:85 · st:225; ht:237 (run as two batches, because the AC's four tasks exceed `MAX_FIRST_TASKS` 3) | PASS |
| AC-8 | prose clamped, list caps | svc/helpers.ts:230-256 · st:243; ht:199,230,244 | PASS |
| AC-9 | Settings model used | svc/service.ts (`resolveFeatureModel`) · it:145 | PASS |
| AC-10 | English and verbatim instruction | onboarding.system.md (last paragraph) · T/onboarding-prompt.test.ts:48 | PASS |
| AC-11 | 502 generic, reasons, T1 kept | svc/service.ts:288; server/src/platform/llm-failure.ts · st:309 (3 reasons); it:163; T/llm-failure.test.ts:7-38 (for the timeout case the count is asserted only as ≤ 1) | PASS |
| AC-12 | 409 repo_not_indexed, 0 calls | svc/service.ts:235 · it:188 | PASS |
| AC-13 | 409 in progress, generating flag | svc/slots.ts, service.ts:147 · it:205 | PASS |
| AC-14 | cross-workspace 404 | svc/service.ts, repository.ts · it:228 | PASS |
| AC-15 | content-free logs | svc/service.ts:197,230,288; server/src/platform/prompt-log.ts:10 · st:277 | PASS |
| AC-16 | legacy row reads as tour null | svc/service.ts:130 · it:241; T/contracts.test.ts:366 | PASS |
| AC-17 | nav entry, `/onboarding` inactive | client/src/vendor/ui/nav.ts:27; components/app-shell/helpers.ts:29 · helpers.test.ts; Sidebar.test.tsx:29-52 (the add-repository form clause rests on the unchanged page and the e2e 06 flow) | PASS |
| AC-18 | empty state, one request, five sections | C/OnboardingTourView/OnboardingTourView.tsx · vt:76 | PASS |
| AC-19 | polling after 3 s | client/src/lib/hooks/onboarding.ts (`refetchInterval`) · vt:100 | PASS |
| AC-20 | header, meta, order, TOC | OnboardingTourView.tsx · vt:117 | PASS |
| AC-21 | section toggles | C/TourSection/TourSection.tsx · TourSection.test.tsx (native button and click; Enter itself is not simulated) | PASS |
| AC-22 | inert hostile body, no invalid diagram | C/ArchitectureBody/ArchitectureBody.tsx · ArchitectureBody.test.tsx | PASS |
| AC-23 | GitHub links, numbering | C/FileList, C/ReadingPath; lib/onboarding.ts `githubFileUrl` · FileList.test.tsx, ReadingPath.test.tsx, lib/onboarding.test.ts | PASS |
| AC-24 | copy step | C/RunSteps/RunSteps.tsx · RunSteps.test.tsx | PASS |
| AC-25 | task card without scope | C/FirstTasks/FirstTasks.tsx · FirstTasks.test.tsx | PASS |
| AC-26 | share link | OnboardingTourView.tsx header · vt:151 | PASS |
| AC-27 | inline banner, no toast | OnboardingTourView.tsx `ErrorText`, hooks `silentError` · vt:161 | PASS |
| AC-28 | empty section texts | C/FileList, C/RunSteps · their tests | PASS |
| AC-29 | meta without file count | OnboardingTourView/helpers.ts `metaKey` · vt:144 | PASS |
| AC-30 | e2e `06-onboarding` passes unchanged | e2e/specs/06-onboarding.flow.json is unchanged. **Not run:** `e2e:hermetic` needs docker and migrate, which this agent may not run | UNVERIFIABLE |
| AC-31 | slot expiry | svc/slots.ts, service.ts:212 · st:338 | PASS |
| AC-32 | one tour per repo, cascade | svc/repository.ts · it:254 | PASS |
| AC-33 | no README or manifests | svc/service.ts:261, prompt.ts · st:264; T/onboarding-prompt.test.ts:55 | PASS |
| AC-34 | per-IP 429 | svc/routes.ts (`config.rateLimit`); server/src/app.ts:140 · it:270 | PASS |
| AC-35 | indexed_sha, index_changed | svc/service.ts:130,235 · it:282 | PASS |
| AC-36 | index-changed hint | OnboardingTourView.tsx hint block · vt:191 | PASS |
| V-1 | GET p95 and generation time | **Manual:** needs the local stack with 10,000 indexed files | UNVERIFIABLE |
| V-2 | sizing ≤ 1 s | st:362. **Failed in the full unit run** (1464 ms > 1000 ms). Passed when the file was rerun alone (669 ms). The test is load-sensitive | PARTIAL |
| V-3 | no inline strings, old copy gone | All tour components use `t()`; old keys removed from onboarding.json; `useFormatter` and ICU number used. The vendor `ErrorState` Retry label is hard-coded English, outside the tour components | PASS |
| V-4 | contract identical | `diff` of both onboarding.ts is empty | PASS |
| V-5 | US-1 demonstration | **Manual** | UNVERIFIABLE |
| V-6 | US-2/3 demonstration | **Manual** | UNVERIFIABLE |
| V-7 | server log inspection | The automated part passes (st:277,309). **Manual:** inspection of real success and failure log records | UNVERIFIABLE |
| V-8 | ≤ 7,000 tokens on DevDigest | **Manual:** needs a generation and the `prompt.assembled` record | UNVERIFIABLE |
| V-9 | keyboard and screen reader | **Manual** | UNVERIFIABLE |
| V-10 | response ≤ 64 KB | T/contracts.test.ts:371 | PASS |
| V-11 | every AC stubbed, no network | st and it use `MockLLMProvider`/`MockGitClient`; client tests mock fetch | PASS |
| V-12 | syncOn copy | client/messages/en/settings.json:46; grep has no match; `syncTitle`/`syncOff` unchanged | PASS |
| S1 | contracts | both vendor/shared/contracts/onboarding.ts · T/contracts.test.ts:307 onward | PASS |
| S2 | platform helpers | contained-read.ts:57-101, llm-failure.ts, prompt-log.ts · T/contained-read.test.ts:65 onward, llm-failure.test.ts | PASS |
| S3 | pure helpers | svc/constants.ts, helpers.ts · ht (timing case at :207) | PASS |
| S4 | prompt | svc/prompt.ts, onboarding.system.md · T/onboarding-prompt.test.ts | PASS |
| S5 | repository | svc/repository.ts · typecheck; it:254,228 | PASS |
| S6 | service and slots | svc/service.ts, slots.ts · st:153-361 | PASS |
| S7 | routes, registry, rate-limit option | svc/routes.ts, modules/index.ts:46, app.ts:140 · it (all cases) | PASS |
| S8 | client API, hooks, mirror | lib/api.ts:159-166, hooks/onboarding.ts, lib/onboarding.ts · lib/onboarding.test.ts | PASS |
| S9 | nav and active key | nav.ts:27, helpers.ts:29 · helpers.test.ts, Sidebar.test.tsx | PASS |
| S10 | i18n | onboarding.json rewritten, settings.json:46 · client tests load the messages; grep clean (the step's `node -e` JSON parse was not run) | PASS |
| S11 | section components | the six component folders under C/, each with its test | PASS |
| S12 | page and view | ../page.tsx, C/OnboardingTourView/* · vt, helpers.test.ts | PASS |
| S13 | documentation | Deferred by design (runs later) | DEFERRED |
| C1 | shared copies | onboarding.ts diff empty; knowledge.ts and index.ts changed in both | PASS |
| C2 | no migration | no change under server/src/db | PASS |
| C3 | route Zod | svc/routes.ts params, body, response; no `parse()` in handlers | PASS |
| C4 | tenancy join | svc/repository.ts `innerJoin(repos)` and `workspaceId` filter · it:228 | PASS |
| C5 | repo-intel via container | service.ts `onboardingDepsFrom`: `container.repoIntel` | PASS |
| C6 | module registry | server/src/modules/index.ts:16,46 | PASS |
| C7 | client placement | api → hooks → view; strings in messages; colocated folders with tests | PASS |
| C8 | type-only shared imports | every non-test `@devdigest/shared` import in the new client code is `import type` | PASS |
| C9 | Docker only for `*.it.test.ts` | onboarding.it.test.ts gated by `dockerAvailable()`; the others are hermetic | PASS |
| C10 | output discipline | A process rule for the implementers' runs. The reports do not show the piping, so it cannot be checked | UNVERIFIABLE |
| OUT1 | no e2e tour flow | no change under e2e/ | PASS |
| OUT2 | no prompt-logging spec edit | no change under server/Specs | PASS |
| OUT3 | no mcp tools | no change under mcp/ | PASS |
| OUT4 | no reviewer-core change | no change under reviewer-core/ | PASS |
| OUT5 | no folder sync | the service writes only to the DB | PASS |
| OUT6 | intent classifier untouched | intent module not in the diff | PASS |
| WC | whole-change verification | Server unit and `.it` lanes each had 1 failure (both passed on rerun). Client, diff and grep are clean. **Not run:** e2e hermetic and the real page load | PARTIAL |

#### Commands run
- `cd server && pnpm typecheck` → pass
- `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'` → 1 failed, 449 passed (450); failure was V-2 sizing
- `cd server && pnpm exec vitest run test/onboarding-service.test.ts` → 13/13 (V-2 669 ms)
- `cd server && pnpm exec vitest run .it.test` → 1 failed, 92 passed (93); failure was skills.it.test.ts "only ENABLED skills…" (file not touched here)
- `cd server && pnpm exec vitest run test/skills.it.test.ts` → 12/12
- `cd client && pnpm typecheck && pnpm exec vitest run` → typecheck pass; 81 files, 351 tests passed
- contract `diff` → empty; `grep -rn "written to the repo folder" client/messages/` → no match
- Manual: `cd e2e && npm run e2e:hermetic`, and with `./scripts/dev.sh` running and the client dev server restarted, `/repos/<id>/onboarding-tour` and `/onboarding` return 200

#### Spec coverage
| Spec ID (FR / NFR / EC / AC / V) | Ledger rows | Verdict |
|---|---|---|
| FR-002, FR-003, FR-008 | AC-2 | PARTIAL |
| FR-005 | AC-4, AC-33 | PARTIAL |
| FR-006 | AC-4 | PARTIAL |
| FR-009 | AC-6 | PARTIAL |
| FR-024 | AC-17, AC-30 | UNVERIFIABLE |
| FR-001, 004, 007, 010-023, 025-044 | per map | PASS |
| NFR-001 | V-1 | UNVERIFIABLE |
| NFR-002 | AC-4, V-10 | PARTIAL |
| NFR-005 | AC-5, AC-22, V-2 | PARTIAL |
| NFR-006 | AC-4, AC-15, V-7 | PARTIAL |
| NFR-007 | AC-1, V-8 | UNVERIFIABLE |
| NFR-008 | AC-21, V-9 | UNVERIFIABLE |
| NFR-010 | AC-15, V-7 | UNVERIFIABLE |
| NFR-011 | V-4, AC-16, AC-30 | UNVERIFIABLE |
| NFR-003, 004, 009, 012, 013 | per map | PASS |
| EC-4, EC-8 | AC-2 | PARTIAL |
| EC-6 | AC-4, V-2 | PARTIAL |
| EC-7 | AC-5, AC-6, AC-22 | PARTIAL |
| EC-16, EC-24 | AC-4 | PARTIAL |
| EC-25 | AC-6 | PARTIAL |
| EC-1-3, 5, 9-15, 17-23, 26-28 | per map | PASS |
| AC-2, AC-4, AC-6 | same ID | PARTIAL |
| AC-30 | same ID | UNVERIFIABLE |
| All other AC-1..AC-36 | same ID | PASS |
| V-2 | same ID | PARTIAL |
| V-1, V-5-V-9 | same ID | UNVERIFIABLE |
| V-3, V-4, V-10-V-12 | same ID | PASS |

#### Unplanned changes
`server/Insights.md` (appended entries). `C/styles.ts`, `C/useCopyFeedback.ts`, `C/intl.test-utils.tsx` are inside T5's folder but not in S11's file list. Untracked `.claude/skills/workflow-retro/scripts/__pycache__/` is unrelated to this plan.

#### Report discrepancies
T4 reports the service test as passing (13 tests); it passes alone, but V-2 failed in the full unit run. No other contradictions.

#### Gaps to fix
- AC-4 → refuse symlinked or `.env*`-resolving README and manifest files, with a test; add `.env.example` to the clone fixture
- AC-2 → test that `x.test.ts` is excluded (at `getTopFilesByRank` level or through a real repo-intel)
- AC-6 → test a `package.json` whose `deploy` script sits inside `scripts` after the 2,000-char cut
- V-2 → make the sizing test stable under full-suite load (it measured 1464 ms)
- WC → e2e hermetic and real page load still to be run by hand
- AC-30 → run `cd e2e && npm run e2e:hermetic`
- V-1, V-5, V-6, V-7, V-8, V-9 → manual checks
- C10 → not checkable after the fact; no code change
- S13 → deferred to the docs task

Spec note: AC-7 asks for four task scopes, but `MAX_FIRST_TASKS` is 3, so it cannot be met literally (the behaviour is tested in two batches).

## Appendix B: plan-verifier, closure (full report)

### Plan verification: Onboarding Tour (closure, after fix round 1)

#### Verdict
gaps found — 68/78 PASS (1 PARTIAL: WC; 8 UNVERIFIABLE; 1 DEFERRED: S13; 0 MISSING)

AC-2, AC-4, AC-6 and V-2 moved from PARTIAL to PASS. FX-1 is stricter than spec §3 (see Gaps to fix).

#### Ledger (78 items)
Paths: `svc/` = server/src/modules/onboarding/, `T/` = server/test/, `C/` = client/src/app/repos/[repoId]/onboarding-tour/_components/. `it` = T/onboarding.it.test.ts, `st` = T/onboarding-service.test.ts, `ht` = T/onboarding-helpers.test.ts, `vt` = C/OnboardingTourView/OnboardingTourView.test.tsx.

| ID | Item | Implementation · test evidence | Verdict |
|---|---|---|---|
| AC-1 | one call, five sections | svc/service.ts · it (carried) | PASS |
| AC-2 | rank order, notes for sent paths | svc/helpers.ts `orderReadingPath`, repo-intel/service.ts:650 · st:177; st:203 excludes `x.test.ts` through the real `getTopFilesByRank` | PASS |
| AC-3 | critical files flattened | svc/helpers.ts · ht:56 (carried) | PASS |
| AC-4 | bounded inputs, no .env, unsafe paths | platform/contained-read.ts `readContainedHead` refuses symlinks; svc/helpers.ts `boundInputs` · ht:97,115; st:293-298 (`.env`, `.env.example`), st:308 (links to `.env`); T/contained-read.test.ts:100 | PASS |
| AC-5 | delimiters neutralised | svc/prompt.ts · T/onboarding-prompt.test.ts (carried) | PASS |
| AC-6 | grounded steps only, never cut | svc/helpers.ts:222-244 · ht:163,207; st:223, with `deploy` inside `scripts` past the cut (st:46-50) | PASS |
| AC-7 | scope exists and ≤ 300 | svc/helpers.ts `scopeCandidate`, contained-read.ts `containedPathKind` · st:254; ht:258; contained-read.test.ts:107 (two batches, as before) | PASS |
| AC-8 | prose clamped, caps | svc/helpers.ts · st:272; ht (carried) | PASS |
| AC-9 | Settings model | svc/service.ts, platform/container.ts:184 · it (10/10) | PASS |
| AC-10 | English, verbatim | onboarding.system.md · onboarding-prompt.test.ts (carried) | PASS |
| AC-11 | 502, reasons, tour kept | svc/service.ts, platform/llm-failure.ts · st:353; it; llm-failure.test.ts (carried) | PASS |
| AC-12 | 409 not indexed | svc/service.ts · it (carried) | PASS |
| AC-13 | 409 in progress | svc/slots.ts · it (carried) | PASS |
| AC-14 | cross-workspace 404 | svc/repository.ts · it (carried) | PASS |
| AC-15 | content-free logs | svc/service.ts, platform/prompt-log.ts · st:317 (carried) | PASS |
| AC-16 | legacy row is null | svc/service.ts · it; contracts.test.ts (carried) | PASS |
| AC-17 | nav, `/onboarding` inactive | vendor/ui/nav.ts, app-shell/helpers.ts · helpers.test.ts:5-12; Sidebar.test.tsx (literal keys) | PASS |
| AC-18 | empty state | OnboardingTourView.tsx · vt (carried) | PASS |
| AC-19 | polling | hooks/onboarding.ts · vt (carried) | PASS |
| AC-20 | header, meta, TOC | OnboardingTourView.tsx · vt (carried) | PASS |
| AC-21 | section toggles | C/TourSection · TourSection.test.tsx (carried) | PASS |
| AC-22 | inert hostile body | C/ArchitectureBody · its test (carried) | PASS |
| AC-23 | GitHub links, numbering | lib/github-urls.ts `githubFileUrl`, C/FileList, C/ReadingPath · lib/github-urls.test.ts; FileList.test.tsx:11-17; ReadingPath.test.tsx:11-25 | PASS |
| AC-24 | copy step | C/RunSteps · its test (carried) | PASS |
| AC-25 | task card without scope | C/FirstTasks · its test (carried) | PASS |
| AC-26 | share link | OnboardingTourView.tsx · vt (carried) | PASS |
| AC-27 | inline banner | OnboardingTourView.tsx · vt (carried) | PASS |
| AC-28 | empty section texts | FileList.test.tsx:21; ReadingPath.test.tsx:29; RunSteps test (carried) | PASS |
| AC-29 | meta without count | OnboardingTourView/helpers.ts · vt (carried) | PASS |
| AC-30 | e2e 06 unchanged | e2e/ unchanged. `e2e:hermetic` not run: needs docker and migrate, which this agent may not run | UNVERIFIABLE |
| AC-31 | slot expiry | svc/slots.ts · st:378 (carried) | PASS |
| AC-32 | one tour per repo, cascade | svc/repository.ts · it (carried) | PASS |
| AC-33 | no README or manifests | svc/service.ts `readInputs` · st:293; onboarding-prompt.test.ts | PASS |
| AC-34 | per-IP 429 | svc/routes.ts `config.rateLimit`, app.ts · it | PASS |
| AC-35 | indexed_sha, index_changed | svc/service.ts `getTour` · it | PASS |
| AC-36 | index-changed hint | OnboardingTourView.tsx · vt (carried) | PASS |
| V-1 | GET p95, generation time | manual: needs a local stack with 10,000 indexed files | UNVERIFIABLE |
| V-2 | sizing ≤ 1 s | st:402-423 (fastest of up to 3 runs, 1 s bound kept); passed in the full unit run | PASS |
| V-3 | no inline strings | onboarding.json, tour components (carried) | PASS |
| V-4 | contract identical | `diff` of both onboarding.ts is empty | PASS |
| V-5 | US-1 demonstration | manual | UNVERIFIABLE |
| V-6 | US-2/3 demonstration | manual | UNVERIFIABLE |
| V-7 | log inspection | automated part st:317; inspection of real log records is manual | UNVERIFIABLE |
| V-8 | ≤ 7,000 tokens | manual: needs a real generation | UNVERIFIABLE |
| V-9 | keyboard, screen reader | manual | UNVERIFIABLE |
| V-10 | response ≤ 64 KB | T/contracts.test.ts (carried) | PASS |
| V-11 | stubbed, no network | st, it, client tests (carried) | PASS |
| V-12 | syncOn copy | settings.json; grep for old copy has no match | PASS |
| S1 | contracts | both onboarding.ts · contracts.test.ts (carried) | PASS |
| S2 | platform helpers | contained-read.ts, llm-failure.ts, prompt-log.ts · contained-read.test.ts, llm-failure.test.ts | PASS |
| S3 | pure helpers | svc/helpers.ts, constants.ts · ht:29-290 | PASS |
| S4 | prompt | svc/prompt.ts · onboarding-prompt.test.ts (carried) | PASS |
| S5 | repository | svc/repository.ts · it (carried) | PASS |
| S6 | service and slots | svc/service.ts, slots.ts · st; typecheck. Changed by FX-2: deps are wired in container.ts:177 and `onboardingDepsFrom` no longer exists | PASS |
| S7 | routes, registry, rate limit | svc/routes.ts uses `app.container.onboarding` (one instance per app), modules/index.ts:46 · it 10/10 | PASS |
| S8 | client API, hooks, mirror | lib/api.ts, hooks/onboarding.ts, lib/onboarding.ts · lib/onboarding.test.ts. `githubFileUrl` now lives in lib/github-urls.ts (FX-8) | PASS |
| S9 | nav and active key | nav.ts, app-shell/helpers.ts · helpers.test.ts; Sidebar.test.tsx; typecheck | PASS |
| S10 | i18n | onboarding.json, settings.json (carried) | PASS |
| S11 | section components | six folders under C/, each with a test; shared files moved up to the route folder (FX-9) | PASS |
| S12 | page and view | ../page.tsx, C/OnboardingTourView · vt (carried) | PASS |
| S13 | documentation | still deferred: no README change in the working tree | DEFERRED |
| C1 | shared copies | onboarding.ts diff empty (others carried) | PASS |
| C2 | no migration | nothing changed under server/src/db | PASS |
| C3 | route Zod | svc/routes.ts params, body, response | PASS |
| C4 | tenancy join | svc/repository.ts (carried) | PASS |
| C5 | repo-intel via container | platform/container.ts:183 `repoIntel: this.repoIntel` | PASS |
| C6 | module registry | modules/index.ts:16,46 | PASS |
| C7 | client placement | FX-8 and FX-9 moves keep lib and route-folder placement | PASS |
| C8 | type-only shared imports | non-test client code uses `import type` (lib/onboarding.ts:2) | PASS |
| C9 | Docker only for `.it` | it gated; unit lane hermetic | PASS |
| C10 | output discipline | a process rule; cannot be checked from the reports | UNVERIFIABLE |
| OUT1 | no e2e tour flow | e2e/ unchanged | PASS |
| OUT2 | no prompt-logging spec edit | server/Specs unchanged | PASS |
| OUT3 | no mcp tools | mcp/ unchanged in the working tree | PASS |
| OUT4 | no reviewer-core change | reviewer-core/ unchanged in the working tree | PASS |
| OUT5 | no folder sync | service writes only to the DB (carried) | PASS |
| OUT6 | intent classifier untouched | not in the working-tree changes | PASS |
| WC | whole-change verification | server unit 455/455, onboarding.it 10/10, client 351/351, both typechecks, contract diff and grep clean. e2e hermetic and the real page load not run; the full `.it` lane was not re-run (closure) | PARTIAL |

#### Commands run
- `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'` → 43 files, 455 tests passed
- `cd server && pnpm exec vitest run test/onboarding.it.test.ts` → 10 passed
- `cd server && pnpm typecheck` → pass
- `cd client && pnpm typecheck` → pass
- `cd client && pnpm exec vitest run` → 82 files, 351 tests passed
- contract `diff` → empty; `grep -rn "written to the repo folder" client/messages/` → no match

#### Spec coverage
| Spec ID (FR / NFR / EC / AC / V) | Ledger rows | Verdict |
|---|---|---|
| FR-002, FR-003, FR-008, EC-4, EC-8, AC-2 | AC-2 | PASS |
| FR-005, FR-006, EC-16, EC-24, AC-4 | AC-4, AC-33 | PASS |
| FR-009, EC-25, AC-6 | AC-6 | PASS by ledger; stricter than §3 (below) |
| FR-010, EC-26, AC-7 | AC-7 | PASS (spec wording item below) |
| FR-033, FR-034, EC-18, AC-23 | AC-23 | PASS |
| NFR-002 | AC-4, V-10 | PASS |
| NFR-005, EC-6, V-2 | AC-4, AC-5, AC-22, V-2 | PASS |
| EC-7 | AC-5, AC-6, AC-22 | PASS |
| NFR-006 | AC-4, AC-15, V-7 | UNVERIFIABLE (V-7) |
| FR-024, NFR-011, AC-30 | AC-17, AC-30, V-4, AC-16 | UNVERIFIABLE (AC-30) |
| NFR-001 / NFR-007 / NFR-008 / NFR-010 | V-1 / V-8 / V-9 / V-7 | UNVERIFIABLE |
| V-1, V-5 to V-9 | same ID | UNVERIFIABLE |
| All other FR, NFR, EC, AC, V | per map (carried) | PASS |

#### Unplanned changes
`server/src/platform/container.ts` (FX-2), `client/src/lib/github-urls.ts` and `.test.ts` (FX-8), the three shared files moved to the `onboarding-tour/` route folder (FX-9), `server/Insights.md`, and the unrelated `.claude/skills/workflow-retro/scripts/__pycache__/`.

#### Report discrepancies
None.

#### Gaps to fix
- FX-1 judgment: a reasonable safety tightening, but it departs from §3 and FR-009. §3 strips any trailing `# comment` before grounding; the code now drops otherwise grounded steps.
- From the regex (helpers.ts:163), not run: `pnpm dev  # starts the app (port 3000)` is dropped, as are comments with apostrophes, `&` or non-ASCII text. `echo "a #b"` is dropped too. AC-6 still passes.
- Recommendation: have specreator amend §3 and FR-009 (comment allowlist, trailing backslash, unbalanced quotes) before the spec is set `implemented`. Consider allowing `()` only if shell safety is rechecked.
- AC-7 → spec wording: four scopes are asked, `MAX_FIRST_TASKS` is 3.
- WC, AC-30 → run `cd e2e && npm run e2e:hermetic` and load the tour page on the real stack.
- V-1, V-5 to V-9 → manual checks. C10 → not checkable. S13 → docs task.
