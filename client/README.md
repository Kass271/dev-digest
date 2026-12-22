# `@devdigest/web` — the studio (Next.js 15)

The DevDigest UI: import repos, browse pull requests, run and read AI reviews,
and author agents. App Router + React Server/Client components, data via
**TanStack Query** hooks over the Fastify API. (This is the starter surface;
later milestones add the Skills, Memory, Eval, Blast/Brief, multi-agent, CI, and
dashboard screens.)

- **Stack:** Next.js 15 (App Router), React 19, TanStack Query, `next-intl`
  (messages in `messages/<locale>/*.json`), `recharts`, `mermaid`,
  `react-markdown`. UI primitives are vendored under `src/vendor/ui`
  (`@devdigest/ui`) and shared Zod contracts under `src/vendor/shared`
  (`@devdigest/shared`).
- **API base:** `NEXT_PUBLIC_API_BASE` (default `http://localhost:3001`), used by
  `src/lib/api.ts`. Every data hook lives in `src/lib/hooks/*`.
- **Run:** `pnpm dev` (`:3000`). **Test:** `pnpm test` (vitest + jsdom, fetch
  mocked — no API needed). **Typecheck:** `pnpm typecheck`.

## UI route map

Routes (`src/app/**/page.tsx`) and the API surface each leans on (via
`src/lib/hooks/*` → `src/lib/api.ts`):

```mermaid
flowchart TD
  ROOT["/"] -->|"useRepos → GET /repos"| PULLS["/repos/:repoId/pulls<br/>PR list"]
  ONB["/onboarding<br/>add repo"] -->|"POST /repos"| API[("Fastify API")]
  PULLS --> PR["/pulls/:number<br/>review detail<br/>(overview · diff (smart order) · findings)"]

  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config · skills · context)"]
  SKILLS["/skills<br/>card grid"] --> SKILL["/skills/:id<br/>editor (config · context · preview · stats · versions)"]
  CTX["/repos/:repoId/context<br/>Project Context: documents, preview, Re-index"]
  CONV["/repos/:repoId/conventions<br/>extract → accept as Skill"]
  SETTINGS["/settings/:section<br/>API keys · models"]
  TOUR["/repos/:repoId/onboarding-tour<br/>Onboarding Tour: generate, read, share"]
  EVAL["/eval<br/>agent cards, recent runs, Run all"] --> EVALAG["/eval/:agentId<br/>dashboard: trend, runs, compare"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /reviews · /pulls/:id/comments<br/>POST /pulls/:id/review · /findings/:id/(accept|dismiss)"| API
  PR -->|"Overview PR Brief: GET · POST /pulls/:id/brief"| API
  AGENTS -->|"/agents · /agents/:id · /agents/:id/skills"| API
  SKILLS -->|"/skills · /skills/:id · /skills/:id/versions"| API
  CONV -->|"GET · POST /repos/:id/conventions(/extract)<br/>PATCH · DELETE /conventions/:id · POST /conventions/:id/accept"| API
  SETTINGS -->|"/settings · /providers"| API
  CTX -->|"GET /repos/:repoId/context/documents(/content)<br/>POST /repos/:id/resync · GET /repos/:id/index-state"| API
  AGENT -->|"Context tab: documents · attachments (GET, PUT)"| API
  SKILL -->|"Context tab: documents · attachments (GET, PUT)"| API
  TOUR -->|"GET /repos/:id/onboarding<br/>POST /repos/:id/onboarding/generate"| API
  EVAL -->|"GET /evals/overview · POST /evals/run-all"| API
  EVALAG -->|"GET /agents/:id/eval-dashboard?days · GET /eval-runs/:id"| API
  AGENT -->|"Evals tab: eval-cases CRUD · POST /agents/:id/eval-runs"| API
  PR -->|"Turn into eval case: POST /findings/:id/eval-case-draft"| API
```

`/onboarding` is the add-repository form; the Onboarding Tour is the separate,
per-repository route above, linked from the sidebar's WORKSPACE group.

The Overview tab of a PR starts with **PR Brief**
(`pulls/[number]/_components/PrBrief`, data via `src/lib/hooks/brief.ts`).
Nothing is generated until the user clicks "Generate brief"; a stored brief shows
on load and can be regenerated. It shows the summary (inside the verdict banner
when a review exists), risk areas, review focus and the missing inputs, with the
Intent and Blast radius panels side by side; without a brief those two panels
stay visible.

A risk or focus item opens `?tab=diff&file=<path>&line=<n>`: Files changed
expands and marks that file, and scrolls to the new-side line when it is in the
diff (otherwise to the file). `line` is optional and must be a positive integer;
an unknown `file` targets nothing, and switching tabs by hand drops both
parameters. An item whose file is not in the PR's diff does not navigate; it
shows "File not in this PR's diff".

Both editors open the Context tab with `?tab=context`. It is one shared component
(`src/components/project-context/ContextTab`); the editor owns the unsaved
selection (`useContextDraft`). The run trace drawer on the PR page lists the sent
documents under "Project Context Attached Specs".

## Evals

Data hooks: `src/lib/hooks/evals.ts`; shared pieces: `src/components/eval` (run tables, metric cards, trend chart, compare modal, `CompareRunsLoader`) and `src/components/eval-case-editor`; strings in `messages/en/{eval,evalUi,evalCase}.json`. Spec: [`../specs/eval-pipeline.md`](../specs/eval-pipeline.md).

- **`/eval`** (nav entry "Eval", `src/app/eval/_components/EvalOverviewView`): one card per agent, the 20 latest runs of all agents, and **Run all** (`POST /evals/run-all`; agents without cases or already running are reported as skipped).
- **`/eval/[agentId]`** (`AgentEvalDashboard`): range selector 7 / 30 / 90 days (default 30), metric cards, trend chart, regression banner, recent-runs table. Pick two runs to open the compare modal. A running run is polled every 2 s.
- **Agent editor, Evals tab** (`?tab=evals`, after Config, Skills, Context; `AgentEditor/_components/EvalsTab`): the agent's cases, New eval case, per-case Run, Delete (a `window.confirm`), Run all cases, a link to the dashboard. Only one run at a time; the buttons disable while one is running, including after a reload.
- **Turn into eval case** (expanded `FindingCard`, `FindingCard/_components/TurnIntoEvalCase`): enabled only for an accepted or dismissed finding; it fetches a draft (`POST /findings/:id/eval-case-draft`) and opens the **Case Editor** prefilled. A draft with an empty diff shows a warning.
- **Case Editor** (`src/components/eval-case-editor`): name, PR title and description, diff, and expectations (`must_find` / `must_not_flag`, file, new-side line range, optional severity and category). A `must_not_flag` expectation needs a confirmation checkbox. Server `422` and `409` codes show inline under the field or as a badge, not as a global toast. "Run on save" starts a single-case run. Client-side limits mirror the server's (`EVAL_LIMITS_MIRROR`).

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts). Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
