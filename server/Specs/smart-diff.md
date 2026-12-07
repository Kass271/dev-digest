# Smart Diff — backend specification

Status: IMPLEMENTED · UI part: [client/Specs/smart-diff.md](../../client/Specs/smart-diff.md)

## 1. Goal

Give reviewers a reading order for a PR: group its changed files by role (core first, boilerplate
last), flag PRs that are too big, and tell the UI which lines of each file carry findings. Fully
deterministic: no LLM, no I/O beyond reading persisted data, no repo-intel.

## 2. Definitions

| Term | Meaning |
|------|---------|
| **Role** | One of `core`, `wiring`, `tests`, `config`, `boilerplate` (`SmartDiffRole`; `.options` order = reading order). |
| **Latest review** | The newest review row with `kind === 'review'` (summaries are skipped). No record groups a multi-agent review, so this is a single row, same rule as `prListSummaries`. |
| **Finding line** | `start_line` of a non-dismissed finding of the latest review, per file; sorted, unique. |
| **Total lines** | Sum of additions + deletions over non-boilerplate files. |

## 3. Role rules

First match wins. Precedence: boilerplate > tests > config > wiring > core. Matching is case-insensitive on the path.

| Role | Rule |
|------|------|
| boilerplate | lockfiles (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `bun.lockb`, `go.sum`, `Cargo.lock`, `poetry.lock`, `Gemfile.lock`, `composer.lock`); migration metadata (a `migrations` segment plus a `meta` segment or basename `_journal.json`); `*.d.ts`, `*.generated.*`, `*.gen.*`, segments `generated`/`__generated__`/`dist`/`build`/`.next`; `.json` under `messages`/`locales`; docs (`*.md`, `*.mdx`, `*.txt`, `LICENSE*`); vendored code under a `vendor` segment NOT followed by `shared` (e.g. `client/src/vendor/ui/**`); binary assets (png, jpg, svg, pdf, fonts, mp4, zip, ...) |
| tests | basename contains `.test.` or `.spec.`; or a segment `__tests__`, `test`, `tests`, `e2e`, `fixtures`, `__fixtures__`, `__mocks__` |
| config | `package.json`, `tsconfig*.json`, `*.config.{js,cjs,mjs,ts,json}`, `.env.*`, `Dockerfile*`, `docker-compose*.yml`, eslint/prettier files, `.editorconfig`, `.npmrc`, `.nvmrc`, `.gitignore`, any `*.yml`/`*.yaml`, anything under `.github/`, `.json` under `.claude/`, and `*.sql` under `migrations` |
| wiring | basename `index.{ts,tsx,js,mjs}`, `routes.ts`, `container.ts`, `app.ts`, `server.ts`, `main.ts`, `providers.tsx`, `page.tsx`, `layout.tsx`; paths containing `/lib/hooks/` or ending in `/lib/api.ts` |
| core | everything else |

Deliberate calls:

- Migration `.sql` files are **config**, not boilerplate: a schema change deserves a close read. Only generated migration metadata (`meta/`, `_journal.json`) is boilerplate.
- `vendor/shared/**` (the `@devdigest/shared` API contracts) is **not** boilerplate: contracts are core, `vendor/shared/index.ts` is wiring. Other `vendor/**` (e.g. `vendor/ui`) is boilerplate.
- `routes.ts`, `page.tsx`, `layout.tsx` are always wiring, even when large (thin by convention).

Examples: `e2e/README.md` -> boilerplate (docs beat tests); `e2e/package.json` -> tests; `client/vitest.config.ts` -> config; `src/__tests__/index.ts` -> tests.

## 4. Split suggestion

`too_big = total_lines > 400` (`SPLIT_THRESHOLD_LINES`). Only when too big, `proposed_splits` groups the non-boilerplate files by top-level path segment (root files under `root`). If that gives fewer than 2 groups, group by role instead; if still fewer than 2, `[]`. Names and files are sorted.

## 5. API contract

`GET /pulls/:id/smart-diff` -> `SmartDiffResponse` (`groups`, `split_suggestion`). Groups follow `SmartDiffRole.options`, empty groups are omitted, files are sorted by path, `pseudocode_summary` is always `null`. `finding_lines` per file as defined above. Params `IdParams` (non-uuid -> 422); response schema declared (extra fields are stripped).

## 6. Tenancy

`SmartDiffService.forPull(workspaceId, prId)` calls `getPull(workspaceId, prId)` first; a missing or foreign PR -> `NotFoundError` (404) before any prId-only read. It reads through the narrow `SmartDiffSource` port, satisfied structurally by `ReviewRepository` (`container.reviewRepo`). No new SQL, no migration, no import of the reviews module.

## 7. Non-goals

- LLM `pseudocode_summary` (stays `null`).
- Repo-intel `file_rank` in the classifier — a possible future refinement of core vs. wiring.
- Persisting the smart diff; it is computed per request.
- Split-PR generation; findings of non-latest reviews.

## 8. Tests

- `test/contracts.test.ts` — five roles, order, unknown role rejected.
- `test/smart-diff-helpers.test.ts` — table-driven `classifyFile` (every rule + precedence conflicts), `latestReviewFindings`, `buildSmartDiff`, `splitSuggestion`.
- `test/smart-diff-service.test.ts` — foreign PR, ordering, newest review only, dismissed excluded, no reviews.
- `test/smart-diff-routes.test.ts` — 200, response stripping, 404, 422 (hermetic `app.inject`).
