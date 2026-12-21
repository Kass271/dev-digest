# client — Insights

### 2026-11-27 - Design formats run cost inconsistently: trace drawer shows $0.00 for typical runs
- **Category:** Contradiction
- **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.tsx:66`, `client/src/components/cost-badge/CostBadge.tsx:11`; design bundle `ScreenTrace` vs `CostBadge`
- **Evidence:** Design `CostBadge` uses 3 dp below $1 (`$0.014`), design trace drawer uses `"$" + cost.toFixed(2)`; mock/real runs cost ~$0.001–0.01, so the drawer renders `$0.00`. Kept per user rule "requirements and design take priority" (workflow Block 11).
- **Suggestion:** Ask design to align the trace drawer with `CostBadge` (reuse `formatCost`); until then don't "fix" TraceBody silently — it is an accepted, deliberate design-following choice.

### 2026-11-27 - Vendored @devdigest/shared copies have drifted between client and server
- **Category:** Contradiction
- **Where:** `client/src/vendor/shared/`, `server/src/vendor/shared/` (also recorded in `server/Insights.md`)
- **Evidence:** `git diff --no-index --stat server/src/vendor/shared client/src/vendor/shared` -> 5 files differ (`adapters.ts`, `contracts/eval-ci.ts`, `contracts/knowledge.ts`, `contracts/productionize.ts`, `contracts/trace.ts`). Client types can silently disagree with what the server sends.
- **Suggestion:** Apply every contract change to BOTH copies and re-diff; don't assume the client copy matches the server.

### 2026-11-27 - PR list lacks the design's Findings and actions columns
- **Category:** Contradiction
- **Where:** `client/src/app/repos/[repoId]/pulls/constants.ts:42` (`COLUMN_KEYS`), `server/src/modules/pulls/routes.ts:116`
- **Evidence:** Design PR list: `Pull request · Author · Size · Score · Findings · Status · Cost · (actions) · Updated`; the starter has no Findings or actions column. The server comment says the per-severity FINDINGS breakdown is intentionally not surfaced on the list.
- **Suggestion:** Don't treat the missing columns as a bug when implementing design changes; place new columns relative to the existing ones (Cost went between Status and Updated).

### 2026-11-27 - @testing-library/user-event is not installed; tests use fireEvent
- **Category:** Improvement
- **Where:** `client/package.json`, `client/node_modules/@testing-library/` (only `dom`, `jest-dom`, `react`)
- **Evidence:** The project `react-testing-library` skill mandates `userEvent`, but importing it fails; all existing client tests (e.g. `RunTraceDrawer.test.tsx`, `PRRow.test.tsx`) use `fireEvent`.
- **Suggestion:** Either add `@testing-library/user-event` as a devDependency or note in the skill that this repo uses `fireEvent`; until then, use `fireEvent` to match existing tests.

### 2026-11-29 - Cost breakdown modal is unreachable when the latest review cost is null
- **Category:** Problem
- **Where:** `client/src/components/cost-badge/CostBadge.tsx:29-34`, `client/src/app/repos/[repoId]/pulls/_components/PRRow/PRRow.tsx:65-74`
- **Evidence:** `CostBadge` returns a plain `—` span before checking `onClick`, so when `pr.cost_usd` is null (latest run unpriced or pre-feature) the PR-list cell is not clickable, even if older runs of the PR have a stored cost. The modal also counts failed/running runs as "with unknown cost".
- **Suggestion:** Render the clickable variant for `—` when `onClick` is set (or open the modal from the row), and exclude non-completed runs from the "unknown cost" count.

### 2026-11-30 - RunHistory delete control is keyboard-inaccessible and has a hard-coded fallback string
- **Category:** Problem
- **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.tsx:213-221`, `:178`
- **Evidence:** The delete-run control is a `<span role="button" onClick>` with no `tabIndex` or `onKeyDown`, so it can't be focused or triggered from the keyboard. The open-trace control right next to it is a real `<button>`. Line 178 renders `r.agent_name ?? "Agent"`, an inline English string, which breaks the "UI strings live in messages/en" rule. Two independent refactor runs found both issues on 2026-11-30.
- **Suggestion:** Make the delete control a `<button type="button">` styled like `iconBtnStyle`, and move the fallback to an i18n key (e.g. `timeline.unknownAgent`). These are behaviour changes, so do them in their own PR, not inside a pure refactor.

### 2026-12-01 - Finding shortcuts fire in every open run at once
- **Category:** Problem
- **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:34-46`, `FindingsTab/FindingsTab.tsx:157`
- **Evidence:** Each `FindingsPanel` (one per open `ReviewRunAccordion`) adds its own `window` keydown listener with its own `focusIdx`. Pressing `a` or `d` with two runs expanded accepts or dismisses a finding in both.
- **Suggestion:** Use one `useFindingShortcuts` hook at the `FindingsTab` level that tracks a single active finding.

### 2026-12-01 - RunStatus onDone re-fires after every re-render once a run finishes
- **Category:** Problem
- **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunStatus/RunStatus.tsx:21-26`, `[number]/page.tsx:156-160`
- **Evidence:** `wasRunning` is set but never reset, and `onDone` is a new inline arrow each render, so the effect calls it again on every parent re-render after completion. Each call invalidates two queries and refetches reviews. Separately, the page never passes `running` to `RunTraceDrawer` (`page.tsx:174-181`), so a live run's trace has no stream.
- **Suggestion:** Reset `wasRunning` after firing (or keep `onDone` in a ref), and pass `running={liveRunIds.includes(traceRunId)}`.

### 2026-12-01 - Query keys are hand-typed literals and the page invalidates raw keys
- **Category:** Improvement
- **Where:** `client/src/lib/hooks/{core,agents,reviews,trace,repo-intel}.ts`, `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:44-58`
- **Evidence:** Every key is an inline literal, with near-collisions like `"pull"`/`"pulls"` and `"agent"`/`"agents"`. The page builds `["pr-active-runs", prId]` and `["pr-runs", prId]` itself, and `useRunReview` invalidates only `["reviews", prId]`.
- **Suggestion:** Add `prKeys`/`repoKeys`/`agentKeys` factories and move all invalidation into the mutation hooks (`.claude/skills/frontend-architecture` §6).

### 2026-12-01 - Several screens bypass i18n entirely
- **Category:** Contradiction
- **Where:** `client/src/app/agents/[id]/page.tsx`, `client/src/app/page.tsx`, `client/src/app/onboarding/_components/AddRepoView/AddRepoView.tsx`, `[number]/_components/FindingsTab/FindingsTab.tsx:89-152`, `PrDetailHeader.tsx`, `ReviewRunAccordion.tsx`
- **Evidence:** `client/AGENTS.md` says UI strings live in `messages/en/*.json`. Three screens never call `useTranslations`, and FindingsTab/PrDetail hard-code labels and hand-build plurals (`finding{s}`). The pulls page header also claims `?sort` lives in the URL (`pulls/page.tsx:1-2`), but `sort` is `useState`.
- **Suggestion:** Migrate screen by screen to `t()` keys with ICU plurals, and either put `?sort` in search params or fix the comment.

### 2026-12-01 - Skill and AGENTS.md disagree on where composed data hooks live
- **Category:** Contradiction
- **Where:** `.claude/skills/frontend-architecture/SKILL.md` §5 (hooks row: "colocated useX.ts, or src/lib/hooks/ when shared"), `client/AGENTS.md` ("Data only via hooks in src/lib/hooks/* → src/lib/api.ts")
- **Evidence:** In frontend-architecture eval round 2 (place-new-feature), the with-skill run put `useRunComparison`, a hook that only combines `usePrReviews` and `usePrRuns`, in the route folder `pulls/[number]/compare/`. The baseline put it in `src/lib/hooks/reviews.ts`. Both readings are defensible from the docs as written.
- **Suggestion:** Decide one rule and state it in both files. For example: hooks that call `api` or own a query key live in `src/lib/hooks`, and route-only hooks that only compose those hooks may be colocated.

### 2026-12-02 - Skills UI spec: import limit contradicts the server, and "needs vetting" has no stored state
- **Category:** Contradiction
- **Where:** `client/Specs/skills.md` §3 (`SkillCard`: "needs vetting (imported, never enabled)"), §4 (import up to 100 KB); `server/Specs/skills.md` N4, §5.1 (also recorded in `server/Insights.md`)
- **Evidence:** The client spec accepts files up to 100 KB, but the server spec rejects a `body` over 20,000 chars, so a mid-size file fails only after submit. The badge needs to know that a skill was never enabled, but planned migration 0011 adds only `updated_at`, the unique name index and `skill_versions.note`. Nothing records "never enabled", so the badge would come back whenever an imported skill is disabled again.
- **Suggestion:** Validate the import against the server's body limit. Either add `vetted_at` to migration 0011, or define the badge as "imported and disabled" in both specs.

### 2026-12-02 - Skill editor draft is lost on tab switch; "confirm on navigate away" has no App Router API
- **Category:** Problem
- **Where:** `client/Specs/skills.md` §2 (`?tab=` via `router.replace`, one component per tab), §4 (Config tab, Preview tab)
- **Evidence:** The spec keeps the unsaved body inside `ConfigTab` and renders one component per tab, so switching to Preview unmounts the draft, and Preview is specified to show only the saved body. The spec also says navigating away asks for confirmation, but the Next.js App Router has no route-change blocking; `beforeunload` covers only reload and close.
- **Suggestion:** Hold the draft in `SkillEditor` and let Preview render it. Scope the leave guard to `beforeunload` plus in-app skill-card clicks, or drop it from the spec.

### 2026-12-02 - Global mutation error toast double-reports inline form errors; skill constants need a shared home
- **Category:** Improvement
- **Where:** `client/src/lib/providers.tsx` (`MutationCache.onError`), `client/src/lib/hooks/skills.ts`, `client/src/lib/skills.ts`
- **Evidence:** Every mutation error was toasted globally, so the Skills Config tab's 409 conflict banner and "name taken" message would also raise an error toast. `client/Specs/skills.md` §3 puts `SKILL_TYPE`/`SKILL_SOURCE` in `app/skills/_components/constants.ts`, but the Agent Editor Skills tab (another route) needs them too, which would be a sideways import (frontend-architecture §1.3).
- **Suggestion:** Mutations that render their own error now set `meta: { silentError: true }` (honoured in `providers.tsx`); reuse it instead of adding local try/catch. Skill type/source maps and `estimateTokens` live in `src/lib/skills.ts`, and the pill/tile in `src/components/skill-type-pill/`; update the spec if it is revised.

### 2026-12-02 - A runtime value import from @devdigest/shared 500s every page while tsc and vitest stay green
- **Category:** Problem
- **Where:** `client/src/lib/skills.ts` (`SKILL_LIMITS` mirror), `client/src/lib/feature-models.ts:3-11`, `client/src/vendor/shared/index.ts:17`
- **Evidence:** The Skills UI first imported `SKILL_LIMITS` (a value) from `@devdigest/shared` in 7 files. `pnpm typecheck` and 122/122 vitest tests passed, but `next dev` returned 500 on `/`, `/agents` and `/skills` with "Module not found: Can't resolve './contracts/findings.js'": webpack can't resolve the vendored index's `.js` re-exports. Only `import type` is safe. The rule lives only in a code comment in `feature-models.ts`.
- **Suggestion:** Mirror values client-side with a sync test (`skills.test.ts` asserts the mirror equals the shared value), and always load a real page after a client change. Long term, add an ESLint `no-restricted-imports` rule for value imports from `@devdigest/shared`, or set `webpack.resolve.extensionAlias` in `next.config`.

### 2026-12-02 - The UI kit Checkbox had no accessible name; the agent Skills tab checkboxes were unlabeled
- **Category:** Problem
- **Where:** `client/src/vendor/ui/kit/Checkbox.tsx`, `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/SkillsTab.tsx`
- **Evidence:** `Checkbox` renders `role="checkbox"` with only an optional visible `label`. The Skills tab used it without one, so Playwright's `getByLabel('Attach api-error-contract')` timed out (`scripts/verify-skills.mjs` run 1), even though the i18n key `agents.skills.attach` existed. RTL tests passed because they query by `[role="checkbox"]`.
- **Suggestion:** Pass the new `ariaLabel` prop whenever a Checkbox has no visible label, and query checkboxes by role and name in tests.

### 2026-12-03 - Feature Models: the dropdown is empty until the OpenRouter list loads, and the "live prices" note shows while loading
- **Category:** Problem
- **Where:** `client/src/app/settings/[section]/_components/SettingsView/_components/SettingsModels/SettingsModels.tsx:24-28`, `client/src/vendor/ui/kit/SearchableSelect.tsx`
- **Evidence:** `noModels` is `models !== undefined && models.length === 0`, so while `useProviderModels("openrouter")` is still loading the page shows "Prices are pulled live from OpenRouter", and each dropdown holds only the current value. Two demo recordings opened the Conventions select before the list arrived. The search found "No matches", nothing was picked, and extraction then failed with "OPENAI_API_KEY is not configured" because the `openai/gpt-5.4` default stayed in place.
- **Suggestion:** Show a loading state in the dropdown (or disable it) until `models` is defined, and show the live-prices note only once the list has loaded. Browser flows should wait for a real option before picking.

### 2026-12-04 - Intent panel cannot show "cached": PrIntentResponse has no such flag
- **Category:** Contradiction
- **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/IntentPanel/IntentPanel.tsx`, `client/Specs/intent-layer.md`
- **Evidence:** The plan's AC10 lists "cached/stale state" in the panel, but `PrIntentResponse = {intent, stale}` carries no `cached`; only the run trace snapshot has `status: cached|derived`. The panel therefore shows `stale` only.
- **Suggestion:** If the panel should show cached, add `cached: boolean` to `PrIntentResponse` in both vendored copies and the POST handler; otherwise strike it from the AC.

### 2026-12-04 - Follow-up: 2026-12-04 - Intent panel cannot show "cached": PrIntentResponse has no such flag
- **Category:** Contradiction
- **Refers to:** "2026-12-04 - Intent panel cannot show \"cached\": PrIntentResponse has no such flag"
- **Update:** fixed
- **Evidence:** `PrIntentResponse.cached` added to both vendored copies (GET: stored record present; POST: `DeriveResult.cached`); `IntentPanel` renders a `intent.cached` badge; covered in `IntentPanel.test.tsx`.

### 2026-12-05 - A long-running `next dev` misses route folders added by a git merge (404)
- **Category:** Problem
- **Where:** `client/src/app/skills/page.tsx`, `client/src/app/repos/[repoId]/conventions/page.tsx`; dev server from `./scripts/dev.sh` / `pnpm dev`
- **Evidence:** `next dev -p 3000` started 2026-11-25 kept serving after PR #2 (merged 2026-12-04) added `/skills` and `/repos/:id/conventions`: both returned 404 while edits to existing routes (Intent panel) hot-reloaded fine. A fresh `next dev -p 3002` on the same checkout returned 200 for both. The API (tsx watch) was not affected.
- **Suggestion:** After a pull/merge/branch switch that adds route folders, restart the client dev server before treating a 404 as a code bug; check the server's start time with `ps -o lstart= -p $(lsof -tiTCP:3000 -sTCP:LISTEN)`.

### 2026-12-05 - Follow-up: A long-running `next dev` misses route folders added by a git merge (404)
- **Category:** Problem
- **Refers to:** "2026-12-05 - A long-running `next dev` misses route folders added by a git merge (404)"
- **Update:** new evidence
- **Evidence:** Do NOT verify by starting a second `next dev` (e.g. on port 3002) in the same `client/` folder: both share the `client/.next` build folder, the second rewrote it and the running :3000 server then served "Application error: a client-side exception has occurred". Fix: stop the old server, clear the `client/.next` folder, start one `pnpm dev`, hard-reload the browser. To compare servers side by side, use a separate worktree (its own `.next`).

### 2026-12-13 - i18n and hooks describe a Project Context page that was never built
- **Category:** Contradiction
- **Where:** `client/messages/en/context.json:1-24`, `client/src/lib/hooks/repo-intel.ts:28`, `client/src/components/app-shell/helpers.ts:30`, `client/src/vendor/ui/nav.ts:21-36`
- **Evidence:** `context.json` has a "Project Context" page (`.devdigest/specs/`, chunks, re-index, edit) and `activeKeyFor` maps `/context`, but no nav entry or `page.tsx` route exists; `repo-intel.ts:28` refers to a non-existent `ProjectContextView`.
- **Suggestion:** Treat these as leftovers, not a contract; `docs/specs/2026-12-13-project-context.md` replaces "Chunks" with "Tokens Total" (FR-033) and proposes removing the rest (P-3).

### 2026-12-13 - A never-indexed repository still reports an `updatedAt` (the epoch)
- **Category:** Problem
- **Where:** `server/src/modules/repo-intel/service.ts:189-205`, `client/src/app/repos/[repoId]/context/_components/ProjectContextView/helpers.ts`
- **Evidence:** `getIndexState` synthesises `updatedAt: new Date(0)` with `degradedReason: 'no_data'` when no index row exists, so a "last indexed <relative time>" line built from a truthy `updatedAt` would read "57 years ago".
- **Suggestion:** Treat an epoch `updatedAt` as "no index state" (see `indexedAt`) wherever the index time is shown (also affects `server/`, which owns the synthesised row).

### 2026-12-13 - Follow-up: i18n and hooks describe a Project Context page that was never built
- **Category:** Contradiction
- **Refers to:** "2026-12-13 - i18n and hooks describe a Project Context page that was never built"
- **Update:** fixed
- **Evidence:** The route `app/repos/[repoId]/context/page.tsx` and the nav entry in `vendor/ui/nav.ts` exist; `context.json` was rewritten without the chunks, kb, mode and editor keys; `ProjectContextView.test.tsx` covers the page (on feat/lab05-sdd).

### 2026-12-13 - Follow-up: Vendored @devdigest/shared copies have drifted between client and server
- **Category:** Contradiction
- **Refers to:** "2026-11-27 - Vendored @devdigest/shared copies have drifted between client and server"
- **Update:** still present
- **Evidence:** `GitClient.listFiles` was added to both `adapters.ts` copies; their older differences were deliberately left (decision Q-3 of the Project Context plan).

### 2026-12-13 - Skill Context tab can block a save the server would accept
- **Category:** Contradiction
- **Where:** `client/src/components/project-context/ContextTab/useSkillAgentBudget.ts:22-28`, `server/src/modules/project-context/service.ts:368-374`
- **Evidence:** The client adds the draft to every agent in `skill.used_by`, even when the edited skill is disabled; the server checks only agents for which the skill is effective (`effectiveLinks` keeps enabled skills). Found by reading both.
- **Suggestion:** Skip the per-agent check in the client when the skill is disabled; the server rule is the authority (also affects `server/` readers of the limit).

### 2026-12-13 - `activeKeyFor` treats the add-repository screen as the Onboarding Tour
- **Category:** Problem
- **Where:** `client/src/components/app-shell/helpers.ts:29`
- **Evidence:** It returns `onboarding-tour` for any pathname containing `/onboarding`, which includes the add-repository route `/onboarding`.
- **Suggestion:** Match the tour route exactly when the tour page is added.

### 2026-12-14 - The Context tab treats a change of document order as no change
- **Category:** Problem
- **Where:** `client/src/components/project-context/helpers.ts:80-83`
- **Evidence:** reported by the Project Context spec revision: the unsaved-change check compares the attached paths as sets.
- **Suggestion:** compare as ordered lists once the user can reorder, or a pure reorder cannot be saved.

### 2026-12-14 - Brief spec AC-38 calls an 84-line file "collapsed by default", but the diff viewer expands it
- **Category:** Contradiction
- **Where:** `docs/specs/2026-12-14-pr-why-risk-brief.md` (AC-38), `client/src/components/diff-viewer/constants.ts` (`AUTO_EXPAND_MAX_LINES = 200`)
- **Evidence:** a DiffTab test with the AC-38 data (84 added lines) failed its "collapsed without a target" control: the card was open; with 284 lines it passes.
- **Suggestion:** specreator should change AC-38 to more than 200 changed lines; tests of the forced expansion must use such a file or they prove nothing.

### 2026-12-21 - A Modal rendered inside a triaged FindingCard is 60% transparent
- **Category:** Problem
- **Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts:16` (`opacity: muted ? 0.6 : 1`), `client/src/vendor/ui/kit/Modal.tsx` (no portal)
- **Evidence:** the eval-pipeline demo video showed the Case Editor see-through over the PR page; `position: fixed` + `zIndex` do not escape a parent's `opacity`, and "Turn into eval case" only works on triaged (dimmed) cards. Unit tests (jsdom) cannot see it.
- **Suggestion:** render any modal opened from inside a card through `createPortal(…, document.body)` (done in `TurnIntoEvalCase`), or give the kit `Modal` a portal so every caller is safe.
