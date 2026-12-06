# Smart Diff — client specification

Status: IMPLEMENTED · API part: [server/Specs/smart-diff.md](../../server/Specs/smart-diff.md)

## 1. Goal

The "Files changed" tab groups files by role in reviewer reading order, warns about oversized PRs,
and shows the latest review's findings inline under the code they refer to.

## 2. Definitions

| Term | Meaning |
|------|---------|
| **Smart order** | Files grouped by role (default). |
| **Original order** | `pr.files` as the API returns them. |
| **Annotation** | Generic DiffViewer slot item: a line range, a bar colour and a render function. |

## 3. Data layer

- `getPrSmartDiff(prId)` in `lib/api.ts` -> `GET /pulls/:id/smart-diff`.
- `smartDiffKeys` + `useSmartDiff(prId)` in `lib/hooks/smart-diff.ts`.
- `useFindingAction` also invalidates `smartDiffKeys.pr(prId)` (finding lines depend on dismissals).
- `SEV_COLOR`, `SEV_COLOR_FALLBACK`, `SEVERITY_ORDER` live in the route `constants.ts`.

## 4. DiffTab behaviour

- Header "Files changed · N files" + Show/Hide comments (all strings in `messages/en/prReview.json` -> `smartDiff`).
- Toolbar: "N files · +A −D" and the `OrderToggle` (real buttons, `aria-pressed`).
- Smart order: one `RoleGroupHeader` per non-empty group (colour square, label, description, "N files"), then the files; files missing from the smart diff follow the groups.
- `SplitBanner` only when `too_big`: total lines and proposed splits; read-only.
- Loading: skeleton (so FileCard's initial open state sees the annotations). Smart-diff error: falls back to Original order.
- Role colours: core `--accent`, wiring `--warn`, tests `--ok`, config `--sugg`, boilerplate `--text-muted`.

## 5. DiffViewer `annotations` contract

`annotations?: DiffAnnotation[]` — `{ id, path, startLine, endLine, color | null, label, render }`, new-side lines. Callers pass them in priority order; the first coloured annotation covering a line gives the 3px left bar. The card renders under `endLine` if that line is rendered, else `startLine`, else in an unanchored block at the file bottom. Annotations show regardless of the comments toggle. The viewer has no severity knowledge and imports nothing from `app/`.

## 6. Inline findings

Findings of the latest review (newest `kind === "review"`), most severe first, render with `FindingCard` (expanded, Accept/Dismiss). Actions call `useFindingAction().mutate({ findingId, action, prId })`. Dismissed findings get no bar. Files with annotations start expanded.

## 7. Tests

`diff-viewer/annotations.test.ts`, `DiffViewer.test.tsx`; `DiffTab/{helpers,constants,DiffTab}.test.*`; child component tests (`OrderToggle`, `RoleGroupHeader`, `SplitBanner`).
