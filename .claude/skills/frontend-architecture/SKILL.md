---
name: frontend-architecture
description: Frontend architecture for React + Next.js (App Router) codebases — where code lives and how it is layered, not performance. Use this skill whenever you decide or review where to put a component, hook, constant, type, util/helper, API call or business logic; when splitting a large component or page; when adding a new feature, page or route; when choosing between route-colocated `_components/` and shared `components/`; when placing Server vs Client Components, a Data Access Layer or Server Actions; or when organizing TanStack Query hooks and query keys. Also use it for "where should this go", "folder/project structure", "constants file", "utils vs helpers", "extract logic from component", "refactor structure", "organize code" — even if the user never says "architecture". Complements react-best-practices (hook/state anti-patterns) and next-best-practices (framework APIs, optimization); use those for performance or API details.
---

# Frontend Architecture (React + Next.js)

Answers *"where does this code go, and how is it split?"*. Performance, hook anti-patterns and Next.js API details live in `react-best-practices` and `next-best-practices` — don't repeat them here.

Severity tags, same as `react-best-practices`:
- **CRITICAL** — breaks boundaries (server code in the client, cross-feature tangles); expensive to undo later
- **HIGH** — makes code hard to find, test or change
- **MEDIUM** — consistency and readability

Before inventing a structure, look at what the codebase already does (open 2–3 sibling routes/components). Consistency beats any rule below; if the repo has a convention, follow it and only flag the deviation. In DevDigest, §10 is the concrete map.

---

## §1 Guiding principles

1. **Colocate by default, promote on demand (HIGH).** Put code next to the only thing that uses it — files that change together live together. Move it up a level only when a *second* consumer appears. Premature "shared" folders fill with code that has one user and nobody dares delete.
2. **Group by feature/route, not by technical type (HIGH).** A route folder holding its components, constants, helpers and tests "screams" what it does. Global `components/ hooks/ utils/` buckets only hold code that is genuinely shared.
3. **Imports flow one way (CRITICAL):** `app/ (routes) → features/route code → shared (components, lib, vendor)`. Shared code never imports from a route; one route/feature never imports another's private files (`_components`, `helpers.ts`). If two routes need the same thing, promote it to shared — don't reach sideways. Sideways imports turn every refactor into a whole-app refactor.
4. **Keep nesting shallow.** Aim for ≤3–4 levels below a route segment. Deep trees are a sign a component should be promoted or split.
5. **Be consistent.** Next.js is deliberately unopinionated; the project's chosen layout *is* the rule.

## §2 Where components live

| Component is used by… | Put it in | Why |
|---|---|---|
| One route only | `app/<route>/_components/<Name>/` | `_` makes the folder private (never routable) and signals "not for reuse" |
| One parent component only | `<Parent>/_components/<Name>/` (or the parent's `atoms.tsx` for tiny pieces) | Keeps the parent's internals out of the route's namespace |
| ≥2 routes/features | `src/components/<kebab-name>/` | App-level shared building blocks (shells, badges, viewers) |
| Generic, design-system level, no domain knowledge | the UI kit (`@devdigest/ui` / `src/vendor/ui`) | Primitives: Button, Modal, Skeleton… |

- `page.tsx` / `layout.tsx` are **thin composition roots**: read params, call data hooks, choose loading/error/empty state, compose `_components`. Logic-heavy pages are the #1 source of 500-line files. **(HIGH)**
- Promote a component when a second consumer appears — not "because it might be reused". When promoting, strip route-specific assumptions (props instead of `useParams`). **(MEDIUM)**
- Wrap third-party components you use in many places behind your own component, so a library swap touches one file. **(MEDIUM)**

## §3 How to split components

- **One component per folder:** `<Name>/Name.tsx` + `Name.test.tsx` + `index.ts` (a one-line forwarder `export { Name } from "./Name"`). Tests next to the code so they move and get deleted together. **(HIGH)**
- The `index.ts` is a forwarder for *one* component, not an aggregate barrel. Don't create `index.ts` files that re-export many unrelated modules — they hide dependencies and create import cycles. Import a component folder through its forwarder (`./_components/RunRow`, not `./_components/RunRow/RunRow`). Only files *within the same folder* import each other by path (`./helpers`, `./constants`), so the forwarder never imports itself in a cycle. **(MEDIUM)**
- **Extracted code gets its own tests:** when you split out a child component or a `helpers.ts`, add its `*.test.tsx` / `helpers.test.ts` in the same change. A split without tests only moves the risk. **(HIGH)**
- **Never import another component's private files** (`../FindingsPanel/constants`). If two siblings need a value, promote it to the parent route's `constants.ts` (§4). **(HIGH)**
- **Split when a component does more than one thing.** Signals: >~200 lines, several unrelated `useState` groups, JSX sections with their own headings/comments, logic you want to unit-test without rendering. Extract each section into a child component in `_components/`. **(HIGH)**
- **Container vs presentational:** the component that calls data hooks decides *what* (loading/error/data); children receive plain props and decide *how it looks*. Presentational children are trivially testable and reusable. **(HIGH)**
- **Headless hook + dumb views** for interactive widgets with non-trivial state (dropdowns, filters, wizards): the hook is the brain, components are the looks. Don't do this for a 30-line component — indirection has a cost. **(MEDIUM)**
- Helpers used by a component file live *outside* the component body (module scope or `helpers.ts`), never redefined per render. **(MEDIUM)**

## §4 Constants

| Kind | Where |
|---|---|
| Used by one component | top of that component file (module scope) |
| Used by a route and its `_components` | `app/<route>/constants.ts` |
| Used by a big component and its children | `<Name>/constants.ts` |
| Truly app-wide (API base, feature flags, shared enums) | `src/lib/…` module that owns the concept (or `@devdigest/shared` if the server also uses it) |

- **No magic values in JSX or logic** — thresholds, grid templates, status→token maps, page sizes get a named, commented constant. Name says the meaning (`SIZE_SMALL_MAX`), not the value. **(MEDIUM)**
- **UI copy is not a constant.** User-visible strings go to i18n messages (`messages/en/*.json`); constants may hold the *i18n key* (`labelKey: "needs_review"`), not the text. **(HIGH)**
- Don't create a global `constants.ts` dumping ground: a constant belongs to the concept that owns it. **(MEDIUM)**
- Domain enums/types the server also sends belong to the shared contract package, not a client constant — otherwise client and server drift. **(HIGH)**

## §5 Helpers vs utils vs hooks vs lib

Decide by **what the code depends on**, not by how generic it feels:

| It… | Make it a | Put it in |
|---|---|---|
| is a pure function with project/domain knowledge (`sizeOf(pr)`, `relativeTime`) | **helper** | `helpers.ts` next to its users (route or component folder) |
| is a pure, domain-free function (`clamp`, `groupBy`) used in many places | **util** | `src/lib/<topic>.ts` (named by topic, e.g. `github-urls.ts`) |
| calls React hooks (state, effects, context, queries) | **custom hook** `useX` | colocated `useX.ts`, or `src/lib/hooks/` when shared |
| wraps IO / a framework / external system (HTTP client, storage, theme, toast) | **lib module/adapter** | `src/lib/` |

- A function that calls no hooks must not be named `useX` — it misleads readers and the linter. **(HIGH)**
- Hooks describe a *use case* (`usePulls`, `useRunTrace`), not a lifecycle (`useMount`, `useOnUpdate`). **(MEDIUM)**
- No `utils.ts` with 40 unrelated functions: name files by topic, colocate until shared. **(MEDIUM)**
- Helpers are pure and framework-free → unit-test them directly in `helpers.test.ts`. **(MEDIUM)**

## §6 Business / domain logic and data

Layering, from inside out:
1. **Domain rules → pure functions** (`helpers.ts`, or a shared domain module once ≥2 features need the same rule). Filtering, sorting, scoring, status derivation, formatting. No React, no fetch. Testable in isolation.
2. **Server state → data hooks** over a single API client. Components never call `fetch` directly; they call `useX()` which uses the API client. Server cache (TanStack Query) and UI state (`isOpen`, selected tab) are different things — don't copy query data into `useState`. **(CRITICAL)**
3. **Orchestration → custom hook** when a component combines several queries/mutations/derived values; the hook is the adapter between domain functions and React.
4. **Components render** what the hook returns and forward events.

Rules:
- Derive during render instead of storing derived state; event-driven logic in handlers, not Effects. (Details: `react-best-practices`.) **(HIGH)**
- State lives at the closest common parent that needs it; lift only when a sibling/parent needs it; URL state (`?status=`) for anything shareable/bookmarkable. **(HIGH)**
- **Query keys:** keep keys and query fns in the same module as the hooks; export hooks, not raw keys. For a feature with several related queries, use a small key factory (`prKeys.runs(prId)`) so invalidation can't typo a key. **(MEDIUM)**
- Mutations invalidate the keys they affect inside the hook (`onSuccess`), not in the component. **(MEDIUM)**

## §7 Next.js App Router architecture

- **Routing folders only route.** Use `_private` folders for non-route code inside `app/`, `(group)` folders to share layouts without changing URLs. **(MEDIUM)**
- **`'use client'` at the leaves.** It marks a module-graph boundary — everything it imports becomes client code. Put it on the interactive component, keep parents/layouts as Server Components where the app uses RSC. Pass server-rendered content into client wrappers via `children`/props. **(HIGH)**
- **Providers** (query client, theme, i18n) live in one client `providers.tsx` rendered by the root layout — as deep as possible, but once. **(MEDIUM)**
- **One data-fetching approach per app.** Choose either: (a) **client-fetched** — Client Components + TanStack Query against an external API (DevDigest's model: the Fastify server is the backend); or (b) **server-fetched** — Server Components reading via a **Data Access Layer**. Don't mix both for the same data. **(CRITICAL)**
- If using (b): the DAL is a `server-only` module (`import 'server-only'`) that does auth checks and returns minimal DTOs; only it reads `process.env` secrets. **Server Actions are public endpoints** — keep them thin (validate input → call DAL → revalidate) and re-check authorization inside. **(CRITICAL)**
- With TanStack Query + RSC: Server Components only *prefetch* (`HydrationBoundary`); don't use Server Actions as `queryFn` — they're for mutations. **(HIGH)**
- Shared contracts (key + query options, Zod schemas, types) must not import `server-only` or client-only modules so both sides can use them. **(HIGH)**

## §8 Types & contracts

- Component prop types next to the component (`NameProps` in `Name.tsx`); route-shared types in the route's `constants.ts`/`types.ts`. **(MEDIUM)**
- API/domain types that mirror server payloads come from the shared contract package (`@devdigest/shared`) — never re-declare them by hand. In DevDigest that package is vendored twice (`client/src/vendor/shared`, `server/src/vendor/shared`): change both. **(CRITICAL)**
- Validate untrusted external data at the boundary (API client / Server Action input), not deep in components. **(HIGH)**

## §9 Enforcing the boundaries

Rules nobody checks erode. When a codebase grows past a few features, encode §1.3 in lint:
- `import/no-restricted-paths` zones (e.g. `src/components` and `src/lib` may not import from `src/app`), or
- `eslint-plugin-boundaries` element types (`route`, `shared-component`, `lib`) with `default: "disallow"` and an allow-list.

Recommend this; don't add lint dependencies unasked.

## §10 DevDigest conventions (client/)

```
client/src/
├── app/                                  # routes only + their private code
│   └── repos/[repoId]/pulls/
│       ├── page.tsx                      # thin composition root ("use client")
│       ├── constants.ts  helpers.ts  styles.ts   # route-level, shared by its _components
│       ├── _components/PRRow/{PRRow.tsx, PRRow.test.tsx, index.ts}
│       └── [number]/_components/RunTraceDrawer/
│           ├── RunTraceDrawer.tsx  constants.ts  helpers.ts  styles.ts  index.ts
│           └── _components/{TraceBody/, ToolCallRow/, atoms.tsx}   # nested private children
├── components/<kebab-name>/              # shared across routes (cost-badge, app-shell, diff-viewer)
├── lib/
│   ├── api.ts                            # the only HTTP client
│   ├── hooks/{core,agents,reviews,trace,repo-intel}.ts + index.ts   # all TanStack Query hooks
│   └── *.ts                              # topic utils/adapters (github-urls, theme, toast, repo-context)
└── vendor/{ui,shared}                    # @devdigest/ui primitives, @devdigest/shared contracts
messages/en/*.json                        # all UI strings (next-intl)
```

- Data: components → `@/lib/hooks` → `@/lib/api`. No `fetch` in components. `@/lib/hooks/index.ts` is the data layer's public entry — the one accepted aggregate barrel.
- Styles: inline-style objects colocated in `styles.ts` (`s.row(hover)`), tokens via CSS variables (`var(--ok)`).
- Every `_components/<Name>/` has its own `*.test.tsx`.
- Shared folder names are kebab-case (`cost-badge/`), component files PascalCase (`CostBadge.tsx`).

When you notice code that contradicts these conventions or this skill, record it with the `engineering-insights` skill rather than silently "fixing" unrelated code.

---

For good/bad folder trees and code, see [examples.md](examples.md).
Sources & rationale → [references.md](references.md).
