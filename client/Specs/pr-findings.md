# Spec: findings by severity (PR list + Review Runs)

Status: implemented (tutor review of PR #1, 2026-12-03). Server side: [`server/Specs/pr-list-findings.md`](../../server/Specs/pr-list-findings.md).
Design: `FindingsCell`, `FindingsTooltip` and `RunFindings` in the DevDigest design bundle (PR list and `prdetail_runs.jsx`).

## 1. PR list: Findings column
- Column order: `Pull request · Author · Size · Score · Findings · Status · Cost · Updated` (`pulls/constants.ts` `COLUMN_KEYS`, `GRID`).
- `pulls/_components/FindingsCell/`: shows an icon and a count for every non-zero severity of the **latest review** (`PrMeta.findings`), with a dotted underline. Shows "—" when there are no findings or the PR was never reviewed.
- **Tooltip "N findings in this run"** (ICU plural, `list.findings.tooltipTitle`):
  - Opens on hover **and** keyboard focus, and toggles on click. Escape or blur closes it.
  - Lists `PrMeta.latest_findings` (≤ 10, most severe first): severity badge, title, `file:line`, category.
  - When the counts exceed the previews it adds "+N more".
- Accessibility: the trigger is a `<button>` with a name such as "Findings of the latest review: 1 critical, 2 warnings", and the tooltip has `role="tooltip"`, linked by `aria-describedby`. A click on the cell doesn't open the PR (the row is clickable).
- Positioning: `position: fixed` from the trigger's rect, flipping above near the viewport bottom. The table card's `overflow: hidden` would clip an absolutely positioned tooltip.

## 2. Review Runs: severity counters with a filter
- In the **expanded** run card (`pulls/[number]/_components/ReviewRunAccordion/`), above the findings list: `_components/SeverityFilter/` shows one toggle per non-zero severity ("2 CRITICAL · 3 WARNING · 1 SUGGESTION"), with `aria-pressed`.
- Clicking a counter filters **that run's** findings to that severity. Clicking it again, or "Show all", clears the filter. Each card has its own filter state.
- Counters count **non-dismissed** findings (`helpers.ts countBySeverity`), and the filtered list shows the same set (`filterBySeverity`), so the counter and the list always agree. If a dismiss brings a severity to 0, the view falls back to "all".

## i18n
`messages/en/prReview.json`: `list.columns.findings`, `list.findings.*`, `panel.severityFilter.*`.

## Tests
| Test | Covers |
|---|---|
| `FindingsCell.test.tsx` | counts, "—" when empty or unreviewed, tooltip on hover and focus with title and items, "+N more" |
| `PRRow.test.tsx` | the Findings column renders; cost total label and unknown-runs suffix |
| `SeverityFilter.test.tsx` | buttons and `aria-pressed`, toggle, Show all |
| `ReviewRunAccordion.test.tsx` | counts exclude dismissed, clicking filters the list, clicking again restores, the filter is per card |
