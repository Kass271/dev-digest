import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { INTENT_FIXTURE } from './helpers/intent.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { PrDetail, Review, StructuredRequest, StructuredResult } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

/** A CRITICAL finding the model labels as unrelated to the stated intent. */
const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded secret.',
  score: 40,
  findings: [
    {
      id: 'f1',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live key is committed.',
      confidence: 0.95,
      kind: 'finding',
      outside_intent: true,
    },
  ],
};

/** Throws on the intent classifier call only. */
class IntentFailingLLM extends MockLLMProvider {
  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    if (req.schemaName === 'IntentDerivation') throw new Error('boom');
    return super.completeStructured(req);
  }
}

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const calls = (llm: MockLLMProvider) => llm.calls.filter((c) => c.method === 'completeStructured');

/**
 * Intent layer (Testcontainers pg; migration 0012 applied by the harness):
 * routes, cache, Settings model, source fetching rules, tenancy, and the
 * review-run integration (non-fatal step, trace, outside_intent label).
 */
d('Intent layer (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makePr(opts: { body: string | null; wsId?: string }) {
    const name = `intent-api-${seq++}`;
    const wsId = opts.wsId ?? workspaceId;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: wsId,
        repoId: repo!.id,
        number: 482,
        title: 'Add rate limiting',
        author: 'marisa.koch',
        branch: 'feat/rl',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
        body: opts.body,
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/config.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
    });
    return { repo: repo!, pr: pr! };
  }

  async function makeApp(
    o: {
      intentLlm?: MockLLMProvider;
      anthropic?: MockLLMProvider;
      gh?: MockGitHubClient;
      review?: Review;
    } = {},
  ) {
    const intentLlm = o.intentLlm ?? new MockLLMProvider('openrouter', { structuredBySchema: { IntentDerivation: INTENT_FIXTURE } });
    const gh = o.gh ?? new MockGitHubClient({ detail: { body: 'Add rate limiting. Closes #471.' } });
    const reviewLlm = new MockLLMProvider('openai', { structured: o.review ?? REVIEW_FIXTURE });
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        github: gh,
        llm: { openrouter: intentLlm, openai: reviewLlm, ...(o.anthropic ? { anthropic: o.anthropic } : {}) },
      },
    });
    return { app, intentLlm, gh, reviewLlm };
  }

  it('migration 0012 is applied (pr_intent metadata columns, findings.outside_intent)', async () => {
    const cols = await pg.handle.sql`
      select table_name, column_name from information_schema.columns
      where (table_name = 'pr_intent' and column_name in ('input_hash','confidence_level','cost_usd'))
         or (table_name = 'findings' and column_name = 'outside_intent')`;
    expect(cols).toHaveLength(4);
  });

  it('(a) the Settings → Models override is the model actually called', async () => {
    await pg.handle.db.insert(t.settings).values({
      workspaceId,
      key: 'feature_models',
      value: { review_intent: { provider: 'anthropic', model: 'claude-test' } },
    });
    try {
      const anthropic = new MockLLMProvider('anthropic', { structuredBySchema: { IntentDerivation: INTENT_FIXTURE } });
      const { app, intentLlm } = await makeApp({ anthropic });
      const { pr } = await makePr({ body: 'Add rate limiting.' });
      const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent`, payload: {} });
      expect(res.statusCode).toBe(200);
      expect(res.json().intent).toMatchObject({ provider: 'anthropic', model: 'claude-test' });
      const c = calls(anthropic);
      expect(c).toHaveLength(1);
      expect((c[0]!.req as StructuredRequest<unknown>).model).toBe('claude-test');
      expect(calls(intentLlm)).toHaveLength(0);
      await app.close();
    } finally {
      await pg.handle.db.delete(t.settings).where(eq(t.settings.workspaceId, workspaceId));
    }
  });

  it('(b) cache: a second POST makes no LLM call; force makes exactly one; GET agrees', async () => {
    const { app, intentLlm } = await makeApp();
    const { pr } = await makePr({ body: 'Add rate limiting. Closes #471.' });
    const url = `/pulls/${pr.id}/intent`;

    const empty = (await app.inject({ method: 'GET', url })).json();
    expect(empty).toEqual({ intent: null, stale: false, cached: false });

    const first = await app.inject({ method: 'POST', url });
    expect(first.statusCode).toBe(200);
    expect(calls(intentLlm)).toHaveLength(1);
    // default model = registry default (cheap OpenRouter model)
    expect(first.json().intent).toMatchObject({ provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' });

    const second = await app.inject({ method: 'POST', url });
    expect(calls(intentLlm)).toHaveLength(1);
    expect(first.json().cached).toBe(false);
    expect(second.json().cached).toBe(true);
    expect({ ...second.json(), cached: false }).toEqual(first.json());

    const forced = await app.inject({ method: 'POST', url, payload: { force: true } });
    expect(forced.statusCode).toBe(200);
    expect(calls(intentLlm)).toHaveLength(2);

    const got = (await app.inject({ method: 'GET', url })).json();
    expect(got.stale).toBe(false);
    expect(got.cached).toBe(true);
    expect(got.intent.pr_id).toBe(pr.id);
    await app.close();
  });

  it('(c) NULL DB body + empty GitHub body → low confidence capped at 0.40; body persisted', async () => {
    const detail: Partial<PrDetail> = { body: '' };
    const gh = new MockGitHubClient({ detail });
    const intentLlm = new MockLLMProvider('openrouter', {
      structuredBySchema: {
        IntentDerivation: {
          ...INTENT_FIXTURE,
          evidence: [
            { claim: 'Branch hints at rate limiting', tier: 'direct', source_ref: 'branch' },
            { claim: 'Commit adds a limiter', tier: 'direct', source_ref: 'commits' },
            { claim: 'Cites the missing description', tier: 'direct', source_ref: 'pr-description' },
          ],
        },
      },
    });
    const { app } = await makeApp({ gh, intentLlm });
    const { pr } = await makePr({ body: null });
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });
    expect(res.statusCode).toBe(200);
    const rec = res.json().intent;
    expect(rec.confidence).toBeLessThanOrEqual(0.4);
    expect(['low', 'none']).toContain(rec.confidence_level);
    expect(rec.evidence.every((e: { tier: string }) => e.tier !== 'direct')).toBe(true);
    await app.close();
  });

  it('(c2) AC11: a NULL DB body is fetched from GitHub and stored', async () => {
    const { app } = await makeApp();
    const { pr } = await makePr({ body: null });
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });
    const [row] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
    expect(row!.body).toBe('Add rate limiting. Closes #471.');
    await app.close();
  });

  it('(d) same-repo docs fetched at head_sha; external URLs / ticket keys never fetched', async () => {
    const { pr, repo } = await makePr({ body: null });
    const body =
      `See docs/plan.md and https://github.com/acme/${repo.name}/blob/main/docs/spec.md ` +
      `and https://acme.atlassian.net/browse/ABC-123?token=x and ABC-123.`;
    const gh = new MockGitHubClient({
      detail: { body },
      files: { 'docs/plan.md': '# Plan\nRate limit 100/min', 'docs/spec.md': '# Spec' },
    });
    const { app } = await makeApp({ gh });
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });
    expect(res.statusCode).toBe(200);
    const rec = res.json().intent;

    expect(rec.sources.map((s: { id: string }) => s.id)).toEqual(expect.arrayContaining(['doc:docs/plan.md', 'doc:docs/spec.md']));
    expect(gh.fileRequests.map((r) => r.path).sort()).toEqual(['docs/plan.md', 'docs/spec.md']);
    expect(gh.fileRequests.every((r) => r.ref === 'a1b2c3d4')).toBe(true);
    expect(gh.issueRequests).toEqual([]);

    const ext = rec.unresolved_refs.find((u: { kind: string }) => u.kind === 'external_url');
    expect(ext.ref).toContain('acme.atlassian.net');
    expect(JSON.stringify(rec.unresolved_refs)).not.toContain('token=x');
    expect(rec.unresolved_refs.some((u: { kind: string }) => u.kind === 'ticket_key')).toBe(true);
    await app.close();
  });

  it('(e) a foreign workspace PR → 404 on GET and POST', async () => {
    const { app, intentLlm } = await makeApp();
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const { pr } = await makePr({ body: 'x', wsId: other!.id });
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` })).statusCode).toBe(404);
    expect(calls(intentLlm)).toHaveLength(0);
    await app.close();
  });

  it('rejects a non-uuid id (422) before touching the service', async () => {
    const { app } = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/intent' });
    expect([400, 422]).toContain(res.statusCode);
    await app.close();
  });

  async function runReview(app: Awaited<ReturnType<typeof makeApp>>['app'], prId: string, expected = 1) {
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: `Sec-${seq++}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec' },
      })
    ).json();
    const res = await app.inject({ method: 'POST', url: `/pulls/${prId}/review`, payload: { agentId: agent.id } });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id as string;
    const runs = await waitForPrRuns(pg.handle.db, prId, { expected });
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    return { runs, runId, trace };
  }

  it('(f) review run: intent step in the trace + prompt; run cost excludes intent cost', async () => {
    const { app, intentLlm } = await makeApp();
    const { pr } = await makePr({ body: 'Add rate limiting. Closes #471.' });
    const { runs, trace } = await runReview(app, pr.id);

    expect(runs[0]!.status).toBe('done');
    expect(['derived', 'cached']).toContain(trace.intent.status);
    expect(trace.prompt_assembly.intent).toContain('<untrusted source="pr-intent">');
    expect(trace.log.some((e: { msg: string }) => e.msg === 'Deriving PR intent' || e.msg.startsWith('PR intent:'))).toBe(true);
    expect(calls(intentLlm)).toHaveLength(1);
    // Intent cost (0.001) is stored on pr_intent, NOT added to the agent run cost
    // (the review mock reports 0.001 per call; the map-reduce call count is not intent's).
    expect(trace.stats.cost_usd).toBeCloseTo(runs[0]!.costUsd ?? 0, 10);
    const [row] = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(row!.costUsd).toBeCloseTo(0.001, 10);

    // a re-run with unchanged inputs hits the cache (no new intent LLM call)
    const again = await runReview(app, pr.id, 2);
    expect(again.trace.intent.status).toBe('cached');
    expect(calls(intentLlm)).toHaveLength(1);
    await app.close();
  });

  it('(f2) an intent failure never fails the run; the trace log says why', async () => {
    const intentLlm = new IntentFailingLLM('openrouter');
    const { app } = await makeApp({ intentLlm });
    const { pr } = await makePr({ body: 'Add rate limiting.' });
    const { runs, trace } = await runReview(app, pr.id);
    expect(runs[0]!.status).toBe('done');
    expect(trace.intent).toMatchObject({ status: 'failed', reason: 'llm_error' });
    expect(trace.prompt_assembly.intent ?? null).toBeNull();
    expect(trace.log.some((e: { msg: string }) => e.msg.includes('PR intent unavailable'))).toBe(true);
    await app.close();
  });

  it('(g) outside_intent is persisted and returned; severity and score are untouched', async () => {
    const { app } = await makeApp();
    const { pr } = await makePr({ body: 'Add rate limiting. Closes #471.' });
    await runReview(app, pr.id);
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    expect(reviews[0].findings[0]).toMatchObject({ severity: 'CRITICAL', outside_intent: true });
    expect(reviews[0].score).toBe(65);
    await app.close();
  });
});
