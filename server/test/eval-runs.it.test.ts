import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { GitClient, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockLLMProvider } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[eval-runs] Docker not available — skipping integration tests.');
}

const DIFF = [
  'diff --git a/src/config.ts b/src/config.ts',
  '--- a/src/config.ts',
  '+++ b/src/config.ts',
  '@@ -10,3 +10,4 @@',
  '   port: 3000,',
  '+  key: 1,',
  '   redisUrl: x,',
].join('\n');

const CONFIG = { provider: 'openai', model: 'm', system_prompt: 'p', strategy: 'auto', agent_version: 1, skills: [] };
const MARKER = 'hardcoded secrets';
const review = (findings: unknown[]) => ({ verdict: 'comment', summary: 's', score: 70, findings });
const FINDING = {
  id: 'f1',
  severity: 'CRITICAL',
  category: 'security',
  title: 'Hardcoded secret',
  file: 'src/config.ts',
  start_line: 11,
  end_line: 11,
  rationale: 'r',
  confidence: 0.9,
  kind: 'finding',
};

/** Stub model: reports the finding only when the request carries MARKER (the agent prompt). */
class StubLlm extends MockLLMProvider {
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const hit = JSON.stringify(req).includes(MARKER);
    return (await new MockLLMProvider('openai', {
      structured: review(hit ? [FINDING] : []),
    }).completeStructured(req)) as StructuredResult<T>;
  }
}

d('Eval runs (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceId: string;
  let seq = 0;

  const mkApp = (rateLimit = false) =>
    buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      rateLimit,
      overrides: {
        embedder: new MockEmbedder(),
        git: { diff: async () => { throw new Error('no clone'); } } as unknown as GitClient,
        llm: { openai: new StubLlm('openai'), openrouter: new StubLlm('openrouter'), anthropic: new StubLlm('anthropic') },
      },
    });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    workspaceId = ws!.id;
    // The curated seed cases are not under test here.
    await pg.handle.db.delete(t.evalCases);
    app = await mkApp();
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const mkAgent = async (o: { ws?: string; prompt?: string; name?: string; version?: number } = {}) =>
    (
      await pg.handle.db
        .insert(t.agents)
        .values({
          workspaceId: o.ws ?? workspaceId,
          name: o.name ?? `Runs ${++seq}`,
          provider: 'openai',
          model: 'm1',
          systemPrompt: o.prompt ?? `Look for ${MARKER}.`,
          version: o.version ?? 1,
        })
        .returning()
    )[0]!;
  const mkCase = async (agentId: string, name = `c${++seq}`, wsId = workspaceId) =>
    (
      await pg.handle.db
        .insert(t.evalCases)
        .values({
          workspaceId: wsId,
          agentId,
          ownerKind: 'agent',
          ownerId: agentId,
          name,
          inputDiff: DIFF,
          expectedOutput: [{ kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 }],
        })
        .returning()
    )[0]!;
  const start = (agent: string, payload?: unknown, a = app) =>
    a.inject({ method: 'POST', url: `/agents/${agent}/eval-runs`, ...(payload ? { payload: payload as object } : {}) });
  const detail = async (id: string) => (await app.inject({ method: 'GET', url: `/eval-runs/${id}` })).json();
  async function finished(id: string) {
    for (let i = 0; i < 400; i++) {
      const r = await detail(id);
      if (r.status !== 'running') return r;
      await new Promise((res) => setTimeout(res, 25));
    }
    throw new Error('run did not finish');
  }

  it('AC-13/AC-16: runs all cases and reports a completed run with its config snapshot', async () => {
    const agent = await mkAgent({ version: 3 });
    const c1 = await mkCase(agent.id);
    await mkCase(agent.id);
    const res = await start(agent.id);
    expect(res.statusCode).toBe(202);
    const body = res.json();
    expect(body).toMatchObject({ status: 'running', scope: 'all', cases_total: 2, cases_passed: null });
    const run = await finished(body.id);
    expect(run).toMatchObject({ status: 'completed', agent_version: 3, model: 'm1', cases_done: 2, cases_passed: 2 });
    expect(run.dataset_version).toMatch(/^ds-[0-9a-f]{8}$/);
    expect(run.config.system_prompt).toContain(MARKER);
    expect(run.results).toHaveLength(2);
    const cases = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-cases` })).json();
    expect(cases.find((c: { id: string }) => c.id === c1.id)).toMatchObject({ status: 'passed', got: 1 });
  });

  it('AC-14: a second start is 409, no cases is 422, a foreign case is 404', async () => {
    const agent = await mkAgent();
    const c = await mkCase(agent.id);
    const other = await mkAgent();
    const foreign = await mkCase(other.id);
    expect((await start(other.id, { case_ids: [c.id] })).statusCode).toBe(404);
    expect((await start(foreign.id)).statusCode).toBe(404);
    const empty = await mkAgent();
    const none = await start(empty.id);
    expect(none.statusCode).toBe(422);
    expect(none.json().error.code).toBe('no_eval_cases');
    // a running row stands in for a run in flight
    await pg.handle.db.insert(t.evalSuiteRuns).values({
      workspaceId, agentId: agent.id, scope: 'all', status: 'running', config: CONFIG, datasetVersion: 'v', casesTotal: 1,
    });
    const dup = await start(agent.id);
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('eval_run_in_progress');
  });

  it('AC-17: another workspace gets 404 for every run endpoint', async () => {
    const agent = await mkAgent();
    await mkCase(agent.id);
    const run = (await start(agent.id)).json();
    await finished(run.id);
    const [w2] = await pg.handle.db.insert(t.workspaces).values({ name: `W2-runs-${++seq}` }).returning();
    const foreignAgent = await mkAgent({ ws: w2!.id });
    // Same-workspace data is unreachable through a foreign agent id and vice versa.
    expect((await app.inject({ method: 'GET', url: `/agents/${foreignAgent.id}/eval-dashboard` })).statusCode).toBe(404);
    expect((await start(foreignAgent.id)).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/eval-runs/00000000-0000-4000-8000-000000000000' })).statusCode).toBe(404);
  });

  it('AC-25: single-case runs stay out of the dashboard but update case status', async () => {
    const agent = await mkAgent();
    const c1 = await mkCase(agent.id);
    await mkCase(agent.id);
    const r1 = await finished((await start(agent.id)).json().id);
    const r2 = (await start(agent.id, { case_ids: [c1.id] })).json();
    expect(r2.scope).toBe('case');
    await finished(r2.id);
    const dash = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-dashboard` })).json();
    expect(dash.recent_runs.map((r: { id: string }) => r.id)).toEqual([r1.id]);
    expect(dash.trend.map((p: { run_id: string }) => p.run_id)).toEqual([r1.id]);
  });

  it('AC-28: deleting a case keeps its result with the snapshot name', async () => {
    const agent = await mkAgent();
    const c = await mkCase(agent.id, 'doomed');
    const run = await finished((await start(agent.id)).json().id);
    await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` });
    const after = await detail(run.id);
    expect(after.results[0]).toMatchObject({ case_name: 'doomed', case_deleted: true });
    expect(after.results[0].expectations).toHaveLength(1);
  });

  it('AC-30: boot marks leftover running runs failed/interrupted', async () => {
    const agent = await mkAgent();
    const [row] = await pg.handle.db
      .insert(t.evalSuiteRuns)
      .values({ workspaceId, agentId: agent.id, scope: 'all', status: 'running', config: CONFIG, datasetVersion: 'v', casesTotal: 1 })
      .returning();
    const booted = await mkApp();
    await booted.close();
    const [after] = await pg.handle.db.select().from(t.evalSuiteRuns).where(eq(t.evalSuiteRuns.id, row!.id));
    expect(after).toMatchObject({ status: 'failed', error: 'interrupted' });
    expect(after!.finishedAt).not.toBeNull();
  });

  it('AC-34: run-all starts eligible agents and reports the skipped ones', async () => {
    const a = await mkAgent({ name: 'RunAll A' });
    await mkCase(a.id);
    await mkCase(a.id);
    const b = await mkAgent({ name: 'RunAll B' });
    const c = await mkAgent({ name: 'RunAll C' });
    await mkCase(c.id);
    await pg.handle.db.insert(t.evalSuiteRuns).values({
      workspaceId, agentId: c.id, scope: 'all', status: 'running', config: CONFIG, datasetVersion: 'v', casesTotal: 1,
    });
    const res = await app.inject({ method: 'POST', url: '/evals/run-all' });
    expect(res.statusCode).toBe(202);
    const out = res.json();
    expect(out.started.map((r: { agent_id: string }) => r.agent_id)).toContain(a.id);
    expect(out.started.map((r: { agent_id: string }) => r.agent_id)).not.toContain(c.id);
    expect(out.skipped).toEqual(
      expect.arrayContaining([
        { agent_id: b.id, name: 'RunAll B', reason: 'no_eval_cases' },
        { agent_id: c.id, name: 'RunAll C', reason: 'eval_run_in_progress' },
      ]),
    );
    for (const r of out.started) await finished(r.id);
    const ovRes = await app.inject({ method: 'GET', url: '/evals/overview' });
    expect(ovRes.statusCode, ovRes.body).toBe(200);
    const ov = ovRes.json();
    expect(ov.agents.find((x: { agent_id: string }) => x.agent_id === a.id)).toMatchObject({ cases_total: 2 });
    expect(ov.agents.find((x: { agent_id: string }) => x.agent_id === b.id)).toBeUndefined();
  });

  it('AC-35: dashboard range, chronological trend, regression and dataset_changed alerts', async () => {
    const agent = await mkAgent();
    const day = 24 * 3600 * 1000;
    const ins = (daysAgo: number, version: number, precision: number, ds: string) =>
      pg.handle.db.insert(t.evalSuiteRuns).values({
        workspaceId, agentId: agent.id, scope: 'all', status: 'completed',
        startedAt: new Date(Date.now() - daysAgo * day),
        config: { provider: 'openai', model: 'm', system_prompt: 'p', strategy: 'auto', agent_version: version, skills: [] },
        datasetVersion: ds, casesTotal: 1, casesDone: 1, casesPassed: 1, recall: 0.9, precision, citationAccuracy: 1,
      });
    await ins(40, 5, 0.5, 'ds-aaaa0001');
    await ins(10, 6, 0.93, 'ds-aaaa0001');
    await ins(2, 7, 0.91, 'ds-aaaa0001');
    const dash = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-dashboard?days=30` })).json();
    expect(dash.trend.map((p: { agent_version: number }) => p.agent_version)).toEqual([6, 7]);
    expect(dash.alert).toMatchObject({ kind: 'regression', agent_version: 7, previous_version: 6 });
    expect(dash.delta.precision).toBe(-0.02);
    await ins(1, 8, 0.91, 'ds-bbbb0002');
    const changed = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-dashboard?days=30` })).json();
    expect(changed.alert.kind).toBe('dataset_changed');
    expect(changed.delta).toEqual({ recall: null, precision: null, citation_accuracy: null });
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-dashboard?days=5` })).statusCode).toBe(422);
  });

  it('AC-41: deleting an agent removes its cases and runs', async () => {
    const a = await mkAgent();
    const b = await mkAgent();
    await mkCase(a.id);
    await mkCase(b.id);
    const run = await finished((await start(a.id)).json().id);
    await app.inject({ method: 'DELETE', url: `/agents/${a.id}` });
    expect((await app.inject({ method: 'GET', url: `/eval-runs/${run.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/agents/${a.id}/eval-cases` })).statusCode).toBe(404);
    expect(await pg.handle.db.select().from(t.evalCases).where(and(eq(t.evalCases.agentId, b.id)))).toHaveLength(1);
  });

  it('AC-45: the snapshot carries the prompt of its run', async () => {
    const agent = await mkAgent({ prompt: `Look for ${MARKER}.` });
    await mkCase(agent.id);
    const r1 = await finished((await start(agent.id)).json().id);
    await pg.handle.db.update(t.agents).set({ systemPrompt: 'Only comment on naming.' }).where(eq(t.agents.id, agent.id));
    const r2 = await finished((await start(agent.id)).json().id);
    expect(r1.recall).toBe(1);
    expect(r2.recall).toBe(0);
    expect(r1.config.system_prompt).toContain(MARKER);
    expect(r2.config.system_prompt).toBe('Only comment on naming.');
  });

  it('AC-47: snapshots list the skill versions at run start', async () => {
    const agent = await mkAgent();
    await mkCase(agent.id);
    const [skill] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId, name: `secret-gate-${++seq}`, description: 'd', type: 'custom', source: 'manual', body: 'v1 body', version: 1 })
      .returning();
    await pg.handle.db.insert(t.agentSkills).values({ agentId: agent.id, skillId: skill!.id, order: 0 });
    const r1 = await finished((await start(agent.id)).json().id);
    await pg.handle.db.update(t.skills).set({ version: 2, body: 'v2 body' }).where(eq(t.skills.id, skill!.id));
    const r2 = await finished((await start(agent.id)).json().id);
    expect(r1.config.skills).toEqual([{ name: skill!.name, version: 1 }]);
    expect(r2.config.skills).toEqual([{ name: skill!.name, version: 2 }]);
    expect(JSON.stringify(r1.config)).not.toContain('v1 body');
  });

  it('429: the 11th run start within a minute is rate limited', async () => {
    const limited = await mkApp(true);
    const agent = await mkAgent();
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await start(agent.id, undefined, limited)).statusCode);
    await limited.close();
    expect(codes[10]).toBe(429);
    expect(codes.slice(0, 10)).not.toContain(429);
  });
});
