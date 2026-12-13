# client: architecture

Next.js 15 App Router + React 19 + TanStack Query 5 + next-intl. It talks only to the API (`NEXT_PUBLIC_API_BASE`, :3001); no server actions or DB.
Placement rules are in `.claude/skills/frontend-architecture`; gotchas are in the module's insights file (`client/Insights.md`).

## Routes (`src/app/`)
| Route | Screen |
|---|---|
| `/` | landing, redirects to the active repo |
| `/onboarding` | add a repo (GitHub URL), indexing progress |
| `/repos/[repoId]/pulls` | Pull Requests list: score, **Findings** (tooltip), status, **Cost** (total → breakdown modal) |
| `/repos/[repoId]/pulls/[number]` | PR detail: overview, diff, findings, agent runs (timeline + Review Runs with severity filter), run trace drawer |
| `/repos/[repoId]/onboarding-tour` | Onboarding Tour: empty state with generate; five collapsible sections with "On this page", Regenerate, Share link and an index-changed hint; polls every 3 s while the server reports a running generation |
| `/agents`, `/agents/[id]` | agent list and editor (prompt, model, strategy, versions) |
| `/settings/[section]` | keys, models (per-feature model overrides), … |

Each route keeps its own `_components/<Name>/{Name.tsx, styles.ts, index.ts, Name.test.tsx}`, `constants.ts` and `helpers.ts` next to `page.tsx`. Shared UI is in `src/components/` (app shell, `cost-badge`, diff viewer) and the vendored kit in `src/vendor/ui/`.

## Data flow
```mermaid
flowchart LR
  P["page / _components"] --> H["lib/hooks/*.ts<br/>(query-key factories)"]
  H --> A["lib/api.ts<br/>fetch + JSON"]
  A --> API["server :3001"]
  T["@devdigest/shared<br/>(vendor/shared, TYPES only)"] -.-> P & H & A
```
- **Hooks:** `lib/hooks/{core,reviews,agents,trace,repo-intel,onboarding}.ts`. Query keys come from factories; a mutation invalidates the keys it affects.
- **Contracts:** `src/vendor/shared` is a copy of the server's. Change both. The client imports **types only**: a runtime value import (e.g. a constant) makes every page 500 under Next, although tsc and vitest pass. Mirror the value in `lib/` instead.
- **Strings:** every UI string is in `messages/en/*.json` (next-intl, ICU plurals). No inline English in new code.

## Testing
Vitest + React Testing Library, `fireEvent` (`@testing-library/user-event` is not installed). Each component and helper has a colocated test. `pnpm test`, `pnpm typecheck`. Browser flows live in `../e2e`.
