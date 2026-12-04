# frontend-architecture — References

Sources behind every rule in [SKILL.md](SKILL.md). Each entry: what we took from it, and which section (§) it backs.
All links were fetched and checked on **2026-11-30**. Quotes are verbatim from the page.

## A. Official docs

1. **Next.js — Project structure and organization** — https://nextjs.org/docs/app/getting-started/project-structure
   Next.js is "unopinionated"; files inside `app/` are not routable until a `page`/`route` file exists; `_folder` opts out of routing ("safe place for utils"); three strategies (outside `app`, shared at root of `app`, split by route segment); "be consistent across the project". **Backs: §1, §2, §7**
2. **Next.js — Colocation** — https://nextjs.org/docs/app/building-your-application/routing/colocation
   Now serves the same content as #1 (merged into Project structure). Kept for link history. **Backs: §2**
3. **Next.js — Server and Client Components** — https://nextjs.org/docs/app/getting-started/server-and-client-components
   `"use client"` "declare[s] a boundary between the Server and Client module graphs"; add it "at the top of the files that define your interactive components"; pass Server Components to Client Components as props/`children`; "render providers as deep as possible in the tree"; `import 'server-only'` to fail the build on misuse. **Backs: §7**
4. **Next.js — Composition patterns** — https://nextjs.org/docs/app/building-your-application/rendering/composition-patterns
   Now serves the content of #3 (merged). Kept for link history. **Backs: §7**
5. **Next.js — How to think about data security** — https://nextjs.org/docs/app/guides/data-security
   "choosing one data fetching approach and avoiding mixing them"; a Data Access Layer that runs only on the server and returns "safe, minimal Data Transfer Objects (DTOs)"; "only the Data Access Layer should access `process.env`"; `"use server"` actions "stay thin". **Backs: §6, §7**
6. **Next.js blog — How to Think About Security in Next.js** (Sebastian Markbåge, 2023) — https://nextjs.org/blog/security-nextjs-server-components-actions
   "consolidate all data access in there [the DAL]"; "security audits can focus primarily on the Data Access Layer while the UI can rapidly iterate". **Backs: §6, §7**
7. **Next.js — Client-side data fetching with TanStack Query** — https://nextjs.org/docs/app/guides/client-side-data-fetching/tanstack-query
   New query client per server render, one in the browser; "Keep the key and query options together so both call sites share the same identity"; keep that contract free of server-only/client-only imports. **Backs: §6, §7**
8. **TanStack Query — Advanced Server Rendering** — https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr
   "treat Server Components as a place to prefetch data, nothing more"; don't use Server Actions as a `queryFn` — they "remain a good fit for mutations". **Backs: §7**
9. **react.dev — Thinking in React** — https://react.dev/learn/thinking-in-react
   "a component should ideally only be concerned with one thing"; split UI to match the data model; minimal state, "compute everything else on-demand"; state lives at the closest common parent. **Backs: §3, §6**
10. **react.dev — Reusing Logic with Custom Hooks** — https://react.dev/learn/reusing-logic-with-custom-hooks
    Hooks "share stateful logic, not state itself"; hide external-system details behind a hook; "Keep custom Hooks focused on concrete high-level use cases" (no `useMount`-style wrappers); a function that calls no hooks should not be a hook. **Backs: §5, §6**
11. **react.dev — You Might Not Need an Effect** — https://react.dev/learn/you-might-not-need-an-effect
    "If you can calculate something during render, you don't need an Effect"; event-driven logic belongs in handlers, not Effects. **Backs: §6**
12. **React (legacy) — File Structure FAQ** — https://legacy.reactjs.org/docs/faq-structure.html
    "keep files that often change together close to each other"; limit to "three or four nested folders"; "The definition of a 'feature' is not universal". **Backs: §1, §2**

## B. Reference architectures

13. **Bulletproof React — Project Structure** (alan2207) — https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md
    "organize most of the code within the features folder"; per-feature `api/ components/ hooks/ stores/ types/ utils/` — "You don't need all of these folders for every feature"; no cross-feature imports, compose at app level; unidirectional shared → features → app enforced by `import/no-restricted-paths`; prefers direct imports over barrels. **Backs: §1, §2, §9**
14. **Feature-Sliced Design** — https://feature-sliced.design/docs/get-started/overview · Next.js guide: https://feature-sliced.design/docs/guides/tech/with-nextjs
    Layers app → pages → widgets → features → entities → shared; "modules on one layer can only know about and import from modules from the layers strictly below"; "Slices cannot use other slices on the same layer"; segments `ui/api/model/lib/config`. Used as the theory behind the import direction, not adopted wholesale. **Backs: §1, §9**
15. **Martin Fowler site — Modularizing React Applications with Established UI Patterns** (Juntao Qiu, 2023) — https://martinfowler.com/articles/modularizing-react-apps.html
    "Separate view from no-view logic, split the no-view logic further by their responsibilities"; hooks for state, domain models for rules, gateway for data access. **Backs: §6**
16. **Martin Fowler site — Headless Component** (Juntao Qiu, 2023) — https://martinfowler.com/articles/headless-component.html
    "separating the brain of a component from its looks" — logic in a `useX` hook, presentational pieces take props; warns against over-splitting. **Backs: §3, §6**

## C. Practitioner articles

17. **Kent C. Dodds — Colocation** — https://kentcdodds.com/blog/colocation
    "Place code as close to where it's relevant as possible"; tests and helpers next to their users; move out only when truly shared. **Backs: §1, §2, §4, §5**
18. **Kent C. Dodds — State Colocation** — https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster
    Decision chart: used by this component only → keep local; by sibling/parent → lift. Used for the architecture rule, not the perf claim. **Backs: §6**
19. **Kent C. Dodds — Application State Management with React** — https://kentcdodds.com/blog/application-state-management
    "Keep state as close to where it's needed as possible"; separate server cache (react-query) from UI state. **Backs: §6**
20. **Josh W. Comeau — Delightful React File/Directory Structure** — https://www.joshwcomeau.com/react/file-structure/
    Component folder with its own helpers/types/sub-components + `index` forwarder; "A helper is something specific to a given project"; "A utility is a generic function that accomplishes an abstract task"; app-wide `constants`. **Backs: §3, §4, §5**
21. **Robin Wieruch — React Folder Structure Best Practices [2026]** — https://www.robinwieruch.de/react-folder-structure/
    Evolution file → folder per component → technical folders → `features/`; "Only reusable hooks end up in the new hooks/ folder"; "Code flows in one direction"; "Features don't import from each other"; avoid deep nesting. **Backs: §1, §2, §5**
22. **Robin Wieruch — Feature-based React Architecture** — https://www.robinwieruch.de/react-feature-architecture/
    Queries/data functions live in the feature folder; "each feature is decoupled from the others as much as possible". **Backs: §1, §6**
23. **Johannes Kettmann (Profy) — Screaming Architecture** — https://dev.to/profydev/screaming-architecture-evolution-of-a-react-folder-structure-4g25
    `features/` + thin `pages/`; "Only the things you export in your index files should be used in other parts of the app". **Backs: §1, §2**
24. **Johannes Kettmann — Clean(er) React Architecture, Part 6 (business logic)** — https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-6-business-logic-separation-221g · **Part 7 (domain logic)** — https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-7-domain-logic-lg
    "a place to put your business logic apart from util functions and custom hooks"; domain functions on entities with colocated tests; utils become "a dumping ground". Taken as the escalation path, not the default. **Backs: §5, §6**
25. **TkDodo — Effective React Query Keys** — https://tkdodo.eu/blog/effective-react-query-keys
    One query-key factory per feature, colocated (not a global `queryKeys.ts`); "I usually only export custom hooks, so the actual Query Functions as well as Query Keys will stay local". **Backs: §6**
26. **TkDodo — Please Stop Using Barrel Files** — https://tkdodo.eu/blog/please-stop-using-barrel-files
    Barrels in app code cause cycles; import directly; justified for library entry points. Informs the narrow `index.ts` rule. **Backs: §3**
27. **Max Rozen — Guidelines to improve your React folder structure** — https://maxrozen.com/guidelines-improve-react-app-folder-structure
    "Keep your tests with your components"; "Don't move things up into components/ that aren't shared across multiple components". **Backs: §2, §3**
28. **Alex Kondov — Tao of React** — https://alexkondov.com/tao-of-react/
    "Don't group by technical details"; "Group by route/module from the start"; "Create a Common Module"; wrap third-party components. **Backs: §1, §2**

## D. Enforcement tooling

29. **eslint-plugin-boundaries** — https://github.com/javierbrea/eslint-plugin-boundaries
    Classify folders as element types and allow-list dependencies (`default: "disallow"`). **Backs: §9**
30. **eslint-plugin-import `no-restricted-paths`** — https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md
    `zones` with `target`/`from`/`except` to forbid one folder importing another. **Backs: §9**

## Where sources disagree (and what we chose)

| Topic | Positions | Our rule |
|---|---|---|
| Group by feature vs by type | Bulletproof, Wieruch, Kondov, FSD: feature. Comeau: by function. | Feature/route first; type folders only inside `src/lib`, `src/components` for shared code (§1). |
| `index.ts` per folder | TkDodo, Bulletproof: avoid barrels. Comeau, Profy: per-folder forwarder / public API. | One-line forwarder per **component folder** only (repo convention); no aggregate barrels re-exporting many modules (§3). Exception: `@/lib/hooks/index.ts` as the data layer's public entry (§10). |
| Separate use-case/domain layer | Kettmann: dedicated `application/`, `domain/`. Fowler: models. Dodds: colocate. | Pure helpers colocated by default; promote to a shared domain module only when ≥2 features need the rule (§6). |

## Dropped

None — all 30 links verified.
