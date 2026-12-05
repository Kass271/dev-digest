# Intent Layer — client specification

Status: IMPLEMENTED · Backend part: [server/Specs/intent-layer.md](../../server/Specs/intent-layer.md)

## 1. Goal

Show the derived PR intent on the PR detail Overview tab, in the run trace drawer, and tag
findings that fall outside the stated intent.

## 2. Data layer

- `lib/api.ts`: `getPrIntent(prId)`, `derivePrIntent(prId, {force})` (type-only imports from `@devdigest/shared`).
- `lib/hooks/intent.ts`: `intentKeys = {all, pr(prId)}`, `usePrIntent(prId)`, `useDeriveIntent(prId)` (`meta: {silentError: true}`; `onSuccess` sets `intentKeys.pr(prId)`). No auto-derive.
- `lib/feature-models.ts` mirror: `review_intent` = `openrouter` / `deepseek/deepseek-v4-flash`; `feature-models.test.ts` asserts it equals the shared `FEATURE_MODELS`.

## 3. IntentPanel (Overview tab, above Description)

`OverviewTab(prId, prBody)` renders `IntentPanel`. States:
- Loading: skeleton.
- Empty: "No intent derived yet" + "Derive intent" button (`mutate({force:false})`).
- Error: inline (`silentError`).
- Record: summary, type pill, confidence badge (level colour + %), in scope, out of scope, acceptance, sources (kind + ref), unresolved refs as plain text (never `<a>`), meta line (model · derived-at · cost · cached), stale notice when `stale`, "Re-derive" (`force:true`, disabled while pending).
- Low level with no description: hint "Inferred from branch, commits and files — no description".

Real `<button type="button">` only. Model-generated text rendered as plain text.

## 4. RunTraceDrawer

`IntentSection` (status derived/cached/failed/skipped + reason, summary, level, model, cost with note "shared per PR, not included in run cost", sources, unresolved). Old traces without `intent` render nothing. A `PromptBlock` for `prompt_assembly.intent` with `PROMPT_COLORS.intent`.

## 5. FindingCard

"Outside stated intent" tag when `outside_intent === true`. Severity styling unchanged.

## 6. i18n

`messages/en/prReview.json`: `intent.*`, `finding.outsideIntent`. `messages/en/runs.json`: `trace.intent.*`, `trace.prompt.intent`. Description label moves to i18n.

## 7. Tests

`IntentPanel.test.tsx`, `OverviewTab.test.tsx`, `IntentSection.test.tsx`, `FindingCard.test.tsx`, `feature-models.test.ts` — `fireEvent`, query by role/name; unresolved external URL has no link role; old trace has no intent section.

## 8. Out of scope

SettingsModels loading gotcha; auto-derive on view; intent cost in PR list; design artboard (none exists — follows Overview `SectionLabel` style).

## 9. Deviations from this spec (as implemented)

- `OverviewTab` takes `prId` and `prBody` only: the `stale` flag is computed by the server, so `headSha` is not needed. `page.tsx` renders it only once `prId` is resolved.
- The panel has no "cached" marker: `PrIntentResponse` carries no cached flag. Cached/derived is shown in the trace `IntentSection` only.
- Panel uses `useTranslations("prReview")`; keys: `intent.*`, `overview.description`, `finding.outsideIntent`. Trace keys: `trace.intent.*` (incl. `reasonLabel`), `trace.prompt.intent`.
- `IntentSection` uses the `FileText` icon (the `TraceSection` icon union is closed) and `Row`/`atoms`.
- Source / unresolved lists render as `"<kind label> — <ref>"` plain text lines, capped at 8 items.
