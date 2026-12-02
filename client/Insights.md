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
