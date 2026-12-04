# onion-architecture — Examples

Good/bad pairs for [SKILL.md](SKILL.md), modelled on real DevDigest code.

## §7 Route that queries the DB → thin route

```ts
// ❌ modules/pulls/routes.ts (today): presentation does data access + business rules
app.get('/repos/:id/pulls', { schema: { params: IdParams } }, async (req) => {
  const { workspaceId } = await getContext(container, req);
  const [repo] = await container.db.select().from(t.repos)
    .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, req.params.id)));
  if (!repo) throw new NotFoundError('Repo not found');
  let gh: GitHubClient | null = null;
  try { gh = await container.github(); } catch { /* offline fallback */ }
  for (const pr of await gh!.listPulls(repo.owner, repo.name)) {
    await container.db.insert(t.pullRequests).values({ /* … */ }).onConflictDoUpdate({ /* … */ });
  }
  // …score join, cost join, status derivation…
});

// ✅ route: schema → service → return
app.get('/repos/:id/pulls',
  { schema: { params: IdParams, response: { 200: z.array(PrMeta) } } },
  async (req) => {
    const { workspaceId } = await getContext(container, req);
    return pulls.listForRepo(workspaceId, req.params.id);
  });
```

```ts
// ✅ service: use case, tenancy, orchestration (modules/pulls/service.ts)
export class PullsService {
  constructor(private deps: { pulls: PullsRepository; repos: RepoRepository; sync: PullSyncService }) {}

  async listForRepo(workspaceId: string, repoId: string): Promise<PrMeta[]> {
    const repo = await this.deps.repos.getById(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    await this.deps.sync.syncRepo(workspaceId, repo);       // also used by polling
    const rows = await this.deps.pulls.listWithLatestReview(workspaceId, repoId);
    return rows.map((r) => ({ ...r, status: deriveReviewStatus(r) }));   // domain rule
  }
}
```

```ts
// ✅ repository: all SQL, workspace-scoped, returns contract types, batches
export class PullsRepository {
  constructor(private db: Db) {}

  async upsertMany(workspaceId: string, repoId: string, prs: PrImport[], tx: Db = this.db) {
    if (prs.length === 0) return;
    await tx.insert(t.pullRequests)
      .values(prs.map((p) => ({ workspaceId, repoId, ...p })))
      .onConflictDoUpdate({
        target: [t.pullRequests.repoId, t.pullRequests.number],
        set: { title: sql`excluded.title`, status: sql`excluded.status`, openedAt: sql`excluded.opened_at` },
      });
  }
}
```

## §3 / §6 Drizzle row in a "pure" helper

```ts
// ❌ modules/repos/helpers.ts: domain ring typed with an infrastructure row
import * as t from '../../db/schema.js';
export function toRepoDto(row: typeof t.repos.$inferSelect): Repo { /* … */ }

// ✅ the mapper moves into the repository (infrastructure); helpers keep pure rules
// repository.ts
type RepoRow = typeof t.repos.$inferSelect;
const toRepo = (row: RepoRow): Repo => ({ id: row.id, owner: row.owner, name: row.name, /* … */ });
// helpers.ts
export function isValidRepoRef(owner: string, name: string): boolean { /* pure */ }
```

## §4 Vendor type leaking

```ts
// ❌ service knows Octokit
import type { RestEndpointMethodTypes } from '@octokit/rest';
type GhPull = RestEndpointMethodTypes['pulls']['list']['response']['data'][number];
function toPr(p: GhPull) { return { number: p.number, opened: p.created_at }; }

// ✅ the adapter maps to the port's contract type; the service sees only PrImport
// adapters/github/octokit.ts
async listPulls(owner: string, repo: string): Promise<PrImport[]> {
  const { data } = await this.octokit.pulls.list({ owner, repo, state: 'all' });
  return data.map((p) => ({ number: p.number, title: p.title, openedAt: p.created_at /* … */ }));
}
```

## §4 / §9 Fat port with throwing stubs

```ts
// ❌ core requires the whole LLMProvider; OpenRouter stubs what it can't do
class OpenRouterProvider implements LLMProvider {
  complete() { throw new Error('not supported'); }
  embed() { throw new Error('not supported'); }
  completeStructured(req) { /* … */ }
}

// ✅ the core defines the narrow port it actually uses
export interface StructuredLLM {
  completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
}
export interface ReviewInput { llm: StructuredLLM; /* … */ }
```

## §5 Transaction owned by the service

```ts
// ❌ four independent writes; a crash after #2 leaves a review with no findings
await reviews.insertReview(r);
await reviews.insertFindings(findings);
await pulls.markReviewed(prId);
await runs.completeAgentRun(runId);

// ✅ one unit of work
await this.db.transaction(async (tx) => {
  const reviewId = await this.reviews.insertReview(r, tx);
  await this.reviews.insertFindings(reviewId, findings, tx);
  await this.pulls.markReviewed(workspaceId, prId, tx);
  await this.runs.completeAgentRun(workspaceId, runId, tx);
});
```

## §5 Tenancy: ownership check for referenced ids

```ts
// ❌ links any skill uuid, including one from another workspace
async setSkills(agentId: string, skillIds: string[]) { /* insert agent_skills */ }

// ✅ service verifies ownership, repository stays dumb
async setSkills(workspaceId: string, agentId: string, skillIds: string[]) {
  const owned = await this.skills.countOwned(workspaceId, skillIds);
  if (owned !== new Set(skillIds).size) throw new NotFoundError('Skill not found');
  await this.agents.replaceSkills(agentId, skillIds);
}
```

## §6 Business rule in a repository

```ts
// ❌ repository decides when to bump the version (and races: read-modify-write)
async update(id, patch) {
  const current = await this.get(id);
  const nextVersion = isConfigChange(current, patch) ? current.version + 1 : current.version;
  await this.db.update(t.agents).set({ ...patch, version: nextVersion }).where(eq(t.agents.id, id));
}

// ✅ service decides; repository writes atomically
// service
const bump = isConfigChange(current, patch);                 // domain rule
const agent = await this.agents.update(workspaceId, id, patch, { bumpVersion: bump }, tx);
// repository
.set({ ...patch, ...(opts.bumpVersion && { version: sql`${t.agents.version} + 1` }) })
.returning();
```

## §5 Background job that can crash the process

```ts
// ❌ jobs.ts rethrows; nobody awaits `done` → unhandled rejection
const done = this.queue.add(async () => { try { /* … */ } catch (err) { await markFailed(err); throw err; } });
return { id: jobId, done };

// ✅ failure is state, not an exception: the jobs row records it
const done = this.queue.add(async () => { try { /* … */ } catch (err) { await markFailed(err); } });
```

## §7 Error leakage

```ts
// ❌ app.ts: driver/Postgres messages reach the client
reply.status(500).send({ error: { code: 'internal', message: e.message } });

// ✅ generic 5xx message, details only in the log
req.log.error({ err: e }, 'unhandled error');
reply.status(500).send({ error: { code: 'internal', message: 'Internal error' } });
```

## §12 dependency-cruiser (proposed)

```js
// server/.dependency-cruiser.cjs
module.exports = { forbidden: [
  { name: 'routes-no-db', severity: 'error',
    from: { path: '^src/modules/[^/]+/routes\\.ts$' }, to: { path: '^src/db/schema' } },
  { name: 'domain-pure', severity: 'error',
    from: { path: '^src/modules/[^/]+/(helpers|constants|status)\\.ts$' },
    to: { path: '(^src/(db|adapters)/)|node_modules/(fastify|drizzle-orm)' } },
  { name: 'adapters-not-modules', severity: 'error',
    from: { path: '^src/adapters/' }, to: { path: '^src/modules/' } },
  { name: 'no-cross-module-internals', severity: 'error',
    from: { path: '^src/modules/([^/]+)/' },
    to: { path: '^src/modules/([^/]+)/(repository|constants|helpers)', pathNot: '^src/modules/($1|_shared)/' } },
]};
```
