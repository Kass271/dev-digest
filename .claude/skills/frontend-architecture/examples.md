# frontend-architecture — Examples

Good/bad pairs for each section of [SKILL.md](SKILL.md).

## §1 Import direction

```ts
// ❌ shared component reaching into a route's private folder
// src/components/cost-badge/CostBadge.tsx
import { formatCost } from "@/app/repos/[repoId]/pulls/helpers";

// ❌ one route importing another route's _components
// app/agents/page.tsx
import { PRRow } from "@/app/repos/[repoId]/pulls/_components/PRRow";

// ✅ promote what is shared, import downward only
// src/lib/format-cost.ts      ← used by CostBadge and the pulls route
// src/components/cost-badge/CostBadge.tsx
import { formatCost } from "@/lib/format-cost";
```

## §2 Where a new component goes

```
# ❌ "might be reused someday" → global bucket with one consumer
src/components/RunComparisonTable.tsx
src/components/RunComparisonHeader.tsx

# ✅ colocated with the only route that uses it
app/repos/[repoId]/pulls/[number]/compare/
├── page.tsx
├── constants.ts
├── helpers.ts                  # diffRuns(a, b) — pure
├── helpers.test.ts
└── _components/
    ├── RunComparisonTable/{RunComparisonTable.tsx, RunComparisonTable.test.tsx, index.ts}
    └── RunComparisonHeader/{RunComparisonHeader.tsx, RunComparisonHeader.test.tsx, index.ts}
```

## §2 Thin page

```tsx
// ❌ page does fetching, filtering, sorting and renders 300 lines of rows
export default function PullsPage() {
  const [pulls, setPulls] = useState<PrMeta[]>([]);
  useEffect(() => { fetch(`/api/repos/${id}/pulls`).then(r => r.json()).then(setPulls); }, [id]);
  const visible = pulls.filter(p => /* 20 lines */).sort(/* 15 lines */);
  return <div>{/* 250 lines of row JSX */}</div>;
}

// ✅ page composes: params → data hook → state branches → children
export default function PullsPage() {
  const { repoId } = useParams<{ repoId: string }>();
  const status = useSearchParams().get("status") ?? "needs_review";
  const { data, isLoading, isError, refetch } = usePulls(repoId);   // @/lib/hooks
  if (isLoading) return <Skeleton rows={SKELETON_ROWS} />;
  if (isError) return <ErrorState onRetry={refetch} />;
  const visible = filterByStatus(data ?? [], status);                 // ./helpers.ts
  return (
    <>
      <FilterBar status={status} />
      {visible.map(pr => <PRRow key={pr.id} pr={pr} />)}
    </>
  );
}
```

## §3 Splitting a 400-line component

```
# ❌ before
_components/FindingsPanel/FindingsPanel.tsx      # 400 lines: filter state, grouping, severity
                                                 # counting, toolbar, group headers, cards

# ✅ after
_components/FindingsPanel/
├── FindingsPanel.tsx          # ~60 lines: calls useFindingsFilter, composes children
├── FindingsPanel.test.tsx
├── useFindingsFilter.ts       # state: severity/agent/file filters + derived list (headless hook)
├── helpers.ts                 # groupByFile(), countBySeverity() — pure
├── helpers.test.ts
├── constants.ts               # SEVERITY_ORDER, DEFAULT_FILTER
├── index.ts                   # export { FindingsPanel } from "./FindingsPanel";
└── _components/
    ├── FindingsToolbar/       # presentational: props in, events out
    └── FindingsGroup/
```

```tsx
// ✅ headless hook = brain, components = looks
export function useFindingsFilter(findings: Finding[]) {
  const [severity, setSeverity] = useState<Severity | "all">("all");
  const visible = filterFindings(findings, { severity });   // derived, not stored
  const groups = groupByFile(visible);
  return { severity, setSeverity, groups, counts: countBySeverity(findings) };
}
```

## §3 index.ts

```ts
// ✅ one-line forwarder for one component
// _components/PRRow/index.ts
export { PRRow } from "./PRRow";

// ❌ aggregate barrel over unrelated modules (cycles, hidden deps)
// _components/index.ts
export * from "./PRRow";
export * from "./FilterBar";
export * from "./CostBreakdownModal";
export * from "../helpers";
```

## §4 Constants and i18n

```tsx
// ❌ magic values + inline copy
<div style={{ gridTemplateColumns: "1fr 132px 92px 60px" }}>
{lines < 100 ? "Small" : "Large"}
<span>Needs review</span>

// ✅ named constants hold meaning and i18n keys; text lives in messages/en/prReview.json
export const GRID = "1fr 132px 92px 60px";
export const SIZE_SMALL_MAX = 100;
export const STATUS_META = { needs_review: { c: "var(--warn)", labelKey: "needs_review" } };
// …
<span>{t(`list.status.${STATUS_META[status].labelKey}`)}</span>
```

## §5 helper vs util vs hook

```ts
// helpers.ts (route) — pure, knows the domain
export function sizeOf(pr: PrMeta): SizeInfo { /* additions + deletions → S/M/L */ }

// src/lib/github-urls.ts — topic util, used across routes
export function prUrl(repo: string, n: number) { return `https://github.com/${repo}/pull/${n}`; }

// ❌ not a hook — calls no hooks
export function useFormatCost(usd: number) { return `$${usd.toFixed(3)}`; }
// ✅
export function formatCost(usd: number) { return `$${usd.toFixed(3)}`; }
```

## §6 Data layer and query keys

```ts
// ❌ keys typed by hand in several places
useQuery({ queryKey: ["pr-runs", prId], queryFn: … });
qc.invalidateQueries({ queryKey: ["pr-run", prId] });        // typo → stale UI

// ✅ keys + fns colocated with hooks; export hooks only
const prKeys = {
  all: ["pr"] as const,
  runs: (prId: string) => [...prKeys.all, prId, "runs"] as const,
  reviews: (prId: string) => [...prKeys.all, prId, "reviews"] as const,
};
export function usePrRuns(prId: string) {
  return useQuery({ queryKey: prKeys.runs(prId), queryFn: () => api.get<Run[]>(`/pulls/${prId}/runs`) });
}
export function useStartReview(prId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StartReviewInput) => api.post(`/pulls/${prId}/reviews`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: prKeys.runs(prId) }),
  });
}
```

```tsx
// ❌ server data copied into local state
const { data } = useAgents();
const [agents, setAgents] = useState(data ?? []);
useEffect(() => setAgents(data ?? []), [data]);
// ✅ read it directly; local state only for UI (selection, open/closed)
const { data: agents = [] } = useAgents();
const [selectedId, setSelectedId] = useState<string | null>(null);
```

## §7 Server/Client boundary (apps using RSC + DAL)

```
app/settings/profile/
├── page.tsx                     # Server Component: const user = await getProfile();
├── actions.ts                   # "use server" — thin: parse(input) → updateProfile() → revalidatePath()
└── _components/ProfileForm/     # "use client" — the only interactive leaf
src/server/dal/profile.ts        # import "server-only"; auth check; returns ProfileDTO
```

```tsx
// ❌ whole page client-side just because one button is interactive
"use client";
export default function Page() { /* static content + one <button onClick> */ }

// ✅ server page, client leaf; server content passed as children
export default async function Page() {
  const profile = await getProfile();                       // DAL
  return (
    <Card>
      <ProfileSummary profile={profile} />                   {/* server */}
      <ProfileForm defaults={profile}>                       {/* "use client" */}
        <HelpText />                                         {/* server, via children */}
      </ProfileForm>
    </Card>
  );
}
```

```ts
// ✅ Server Action = public endpoint: validate + authorize every time
"use server";
export async function updateProfileAction(raw: unknown) {
  const input = ProfileInput.parse(raw);
  await updateProfile(input);              // DAL re-checks the session
  revalidatePath("/settings/profile");
}
```

In DevDigest the client is client-fetched (TanStack Query → Fastify API), so a new settings page follows the §2 "thin page" example: a client page calls `@/lib/hooks`, mutations go through hooks, and there is no DAL in Next.

## §9 Lint boundaries (recommendation)

```js
// eslint.config.js
"import/no-restricted-paths": ["error", { zones: [
  { target: "./src/components", from: "./src/app" },   // shared must not import routes
  { target: "./src/lib",        from: "./src/app" },
  { target: "./src/lib",        from: "./src/components" },
]}]
```
