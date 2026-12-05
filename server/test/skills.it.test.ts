import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { intentMock } from './helpers/intent.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { Review, StructuredRequest } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills] Docker not available — skipping integration tests.');
}

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const FIXTURE: Review = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };

/**
 * Skills (Testcontainers pg): CRUD, versioning + optimistic concurrency,
 * restore, vetting, workspace isolation, link limits, delete → agent
 * re-snapshot, and the review run using ONLY enabled skills in link order.
 */
d('Skills (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let llm: MockLLMProvider;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    llm = new MockLLMProvider('openai', { structured: FIXTURE });
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient({ diff: DIFF }), llm: { openai: llm, openrouter: intentMock() } },
    });
  }

  let seq = 0;
  const uniq = (p: string) => `${p}-${seq++}`;

  async function createSkill(
    app: Awaited<ReturnType<typeof makeApp>>,
    over: Record<string, unknown> = {},
  ) {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: uniq('skill'), type: 'rubric', body: '# Rule\n- check tests', ...over },
    });
    expect(res.statusCode).toBe(201);
    return res.json();
  }

  async function createAgent(app: Awaited<ReturnType<typeof makeApp>>) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: uniq('Agent'), provider: 'openai', model: 'gpt-4.1', system_prompt: 'p' },
    });
    return res.json();
  }

  it('CRUD round trip; duplicate name → 409 name_taken', async () => {
    const app = await makeApp();
    const s = await createSkill(app, { name: 'crud-skill', description: 'd' });
    expect(s).toMatchObject({ name: 'crud-skill', version: 1, enabled: true, source: 'manual', needs_vetting: false });

    const list = (await app.inject({ method: 'GET', url: '/skills' })).json();
    expect(list.find((x: { id: string }) => x.id === s.id).used_by_count).toBe(0);
    const names = list.map((x: { name: string }) => x.name);
    expect(names).toEqual([...names].sort());

    const dup = await app.inject({ method: 'POST', url: '/skills', payload: { name: 'crud-skill', type: 'custom', body: 'x' } });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('name_taken');

    const del = await app.inject({ method: 'DELETE', url: `/skills/${s.id}` });
    expect(del.json()).toEqual({ ok: true, unlinked_agents: 0 });
    expect((await app.inject({ method: 'GET', url: `/skills/${s.id}` })).statusCode).toBe(404);
    await app.close();
  });

  it('body edit → new version with note; metadata edit → no version; toggle keeps updated_at', async () => {
    const app = await makeApp();
    const s = await createSkill(app);

    const v2 = (await app.inject({
      method: 'PUT', url: `/skills/${s.id}`,
      payload: { expected_version: 1, body: '# Rule v2', version_note: 'Tightened scope' },
    })).json();
    expect(v2.version).toBe(2);

    const meta = (await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { expected_version: 2, description: 'new' } })).json();
    expect(meta.version).toBe(2);
    expect(meta.updated_at >= v2.updated_at).toBe(true);

    const toggled = (await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { enabled: false } })).json();
    expect(toggled.enabled).toBe(false);
    expect(toggled.updated_at).toBe(meta.updated_at);

    const versions = (await app.inject({ method: 'GET', url: `/skills/${s.id}/versions` })).json();
    expect(versions.map((v: { version: number; note: string }) => [v.version, v.note])).toEqual([
      [2, 'Tightened scope'],
      [1, ''],
    ]);
    await app.close();
  });

  it('stale expected_version → 409 version_conflict; missing → 422; limits → 422', async () => {
    const app = await makeApp();
    const s = await createSkill(app);
    await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { expected_version: 1, body: 'a' } });
    const stale = await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { expected_version: 1, body: 'b' } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toMatchObject({ code: 'version_conflict', details: { current_version: 2 } });

    expect((await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { body: 'c' } })).statusCode).toBe(422);
    expect((await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { expected_version: 2, body: 'x'.repeat(20_001) } })).statusCode).toBe(422);
    expect((await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { expected_version: 2, body: 'y', version_note: 'n'.repeat(201) } })).statusCode).toBe(422);
    expect((await app.inject({ method: 'POST', url: '/skills', payload: { name: 'Bad Name', type: 'custom', body: 'x' } })).statusCode).toBe(422);
    await app.close();
  });

  it('restore v1 → new v3 with v1 body; restoring an identical body is a no-op', async () => {
    const app = await makeApp();
    const s = await createSkill(app, { body: 'original' });
    await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { expected_version: 1, body: 'changed' } });
    const r = (await app.inject({ method: 'POST', url: `/skills/${s.id}/versions/1/restore`, payload: { expected_version: 2 } })).json();
    expect(r).toMatchObject({ version: 3, body: 'original' });
    const v2 = (await app.inject({ method: 'GET', url: `/skills/${s.id}/versions/2` })).json();
    expect(v2.body).toBe('changed');
    const v3 = (await app.inject({ method: 'GET', url: `/skills/${s.id}/versions/3` })).json();
    expect(v3.note).toBe('Restored from v1');

    const noop = (await app.inject({ method: 'POST', url: `/skills/${s.id}/versions/1/restore`, payload: { expected_version: 3 } })).json();
    expect(noop.version).toBe(3);
    await app.close();
  });

  it('imported skill starts disabled + needs vetting; first enable vets it', async () => {
    const app = await makeApp();
    const s = await createSkill(app, { source: 'imported_file' });
    expect(s).toMatchObject({ enabled: false, needs_vetting: true, source: 'imported_file' });
    const on = (await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { enabled: true } })).json();
    expect(on).toMatchObject({ enabled: true, needs_vetting: false });
    const off = (await app.inject({ method: 'PUT', url: `/skills/${s.id}`, payload: { enabled: false } })).json();
    expect(off.needs_vetting).toBe(false);
    await app.close();
  });

  it('workspace isolation + link validation (foreign 404, duplicates 422, >12 → 422)', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    const [otherWs] = await pg.handle.db.insert(t.workspaces).values({ name: uniq('other') }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: otherWs!.id, name: 'foreign', description: '', type: 'custom', source: 'manual', body: 'x' })
      .returning();

    expect((await app.inject({ method: 'GET', url: `/skills/${foreign!.id}` })).statusCode).toBe(404);
    const link = await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [foreign!.id] } });
    expect(link.statusCode).toBe(404);
    const one = await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_id: foreign!.id } });
    expect(one.statusCode).toBe(404);

    // Every other path on a foreign skill is 404 too, and the row is untouched.
    const fid = foreign!.id;
    const foreignCalls = [
      { method: 'PUT' as const, url: `/skills/${fid}`, payload: { expected_version: 1, body: 'pwned' } },
      { method: 'PUT' as const, url: `/skills/${fid}`, payload: { enabled: false } },
      { method: 'DELETE' as const, url: `/skills/${fid}` },
      { method: 'GET' as const, url: `/skills/${fid}/versions` },
      { method: 'GET' as const, url: `/skills/${fid}/versions/1` },
      { method: 'POST' as const, url: `/skills/${fid}/versions/1/restore`, payload: { expected_version: 1 } },
    ];
    for (const c of foreignCalls) {
      const r = await app.inject(c);
      expect(r.statusCode, `${c.method} ${c.url}`).toBe(404);
    }
    const [after] = await pg.handle.db.select().from(t.skills).where(eq(t.skills.id, fid));
    expect(after).toMatchObject({ body: 'x', enabled: true, version: 1 });

    const s = await createSkill(app);
    const dup = await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [s.id, s.id] } });
    expect(dup.statusCode).toBe(422);

    const many = [];
    for (let i = 0; i < 13; i++) many.push((await createSkill(app)).id);
    const over = await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: many } });
    expect(over.statusCode).toBe(422);
    await app.close();
  });

  it('run trace is workspace-scoped: a run of another workspace → 404', async () => {
    const app = await makeApp();
    const db = pg.handle.db;
    const [otherWs] = await db.insert(t.workspaces).values({ name: uniq('trace-other') }).returning();
    const [run] = await db.insert(t.agentRuns).values({ workspaceId: otherWs!.id, status: 'done' }).returning();
    await db.insert(t.runTraces).values({
      runId: run!.id,
      trace: { config: { agent: 'x', model: 'm' }, stats: { duration_ms: 0, tokens_in: 0, tokens_out: 0, findings: 0, grounding: '' }, prompt_assembly: { system: 's', skills: null, memory: null, specs: null, user: '' }, tool_calls: [], raw_output: '', memory_pulled: [], specs_read: [], log: [] },
    });
    const res = await app.inject({ method: 'GET', url: `/runs/${run!.id}/trace` });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('used_by_count counts only agents of this workspace (list agrees with detail)', async () => {
    const app = await makeApp();
    const s = await createSkill(app);
    const [otherWs] = await pg.handle.db.insert(t.workspaces).values({ name: uniq('ws-count') }).returning();
    const [foreignAgent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: otherWs!.id, name: 'Foreign', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    // a legacy cross-workspace link (the API now refuses these)
    await pg.handle.db.insert(t.agentSkills).values({ agentId: foreignAgent!.id, skillId: s.id, order: 0 });
    const list = (await app.inject({ method: 'GET', url: '/skills' })).json();
    const detail = (await app.inject({ method: 'GET', url: `/skills/${s.id}` })).json();
    expect(list.find((x: { id: string }) => x.id === s.id).used_by_count).toBe(0);
    expect(detail.used_by).toEqual([]);
    await app.close();
  });

  it('setSkills bumps the agent version and the snapshot holds the new ids; skill_count on list', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    const a = await createSkill(app);
    const b = await createSkill(app);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [b.id, a.id] } });
    expect(res.json().map((l: { skill_id: string }) => l.skill_id)).toEqual([b.id, a.id]);

    const versions = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/versions` })).json();
    expect(versions[0].version).toBe(2);
    expect(versions[0].config.skills).toEqual([b.id, a.id]);

    const list = (await app.inject({ method: 'GET', url: '/agents' })).json();
    expect(list.find((x: { id: string }) => x.id === agent.id).skill_count).toBe(2);
    await app.close();
  });

  it('delete: every linked agent is bumped once and its snapshot EXCLUDES the deleted skill', async () => {
    const app = await makeApp();
    const keep = await createSkill(app);
    const gone = await createSkill(app);
    const a1 = await createAgent(app);
    const a2 = await createAgent(app);
    for (const a of [a1, a2]) {
      await app.inject({ method: 'POST', url: `/agents/${a.id}/skills`, payload: { skill_ids: [keep.id, gone.id] } });
    }
    const detail = (await app.inject({ method: 'GET', url: `/skills/${gone.id}` })).json();
    expect(detail.used_by.map((u: { agent_id: string }) => u.agent_id).sort()).toEqual([a1.id, a2.id].sort());

    const del = (await app.inject({ method: 'DELETE', url: `/skills/${gone.id}` })).json();
    expect(del.unlinked_agents).toBe(2);
    for (const a of [a1, a2]) {
      const v = (await app.inject({ method: 'GET', url: `/agents/${a.id}/versions` })).json();
      expect(v[0].version).toBe(3);
      expect(v[0].config.skills).toEqual([keep.id]);
    }
    await app.close();
  });

  it('concurrent agent edits produce distinct versions (no dropped snapshot)', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    await Promise.all([
      app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { system_prompt: 'one' } }),
      app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { system_prompt: 'two' } }),
    ]);
    const v = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/versions` })).json();
    expect(v.map((x: { version: number }) => x.version)).toEqual([3, 2, 1]);
    await app.close();
  });

  it('review run: only ENABLED skills, in link order, are in the prompt; trace has skills_used', async () => {
    const app = await makeApp();
    const db = pg.handle.db;
    const name = uniq('repo');
    const [repo] = await db.insert(t.repos).values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` }).returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({ workspaceId, repoId: repo!.id, number: 7, title: 'x', author: 'a', branch: 'b', base: 'main', headSha: 'abc', additions: 1, deletions: 0, filesCount: 1, status: 'needs_review' })
      .returning();
    const agent = await createAgent(app);
    const first = await createSkill(app, { name: uniq('first'), body: 'FIRST-RULE' });
    const off = await createSkill(app, { name: uniq('off'), body: 'DISABLED-RULE' });
    const second = await createSkill(app, { name: uniq('second'), body: 'SECOND-RULE' });
    await app.inject({ method: 'PUT', url: `/skills/${off.id}`, payload: { enabled: false } });
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [second.id, off.id, first.id] } });

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr!.id}/review`, payload: { agentId: agent.id } });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(db, pr!.id, { expected: 1 });

    const call = llm.calls.find((c) => c.method === 'completeStructured')!;
    const user = (call.req as StructuredRequest<unknown>).messages.map((m) => m.content).join('\n');
    expect(user).toContain(`<skill name="${second.name}" version="1">`);
    expect(user).not.toContain('DISABLED-RULE');
    expect(user.indexOf('SECOND-RULE')).toBeLessThan(user.indexOf('FIRST-RULE'));

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.skills_used).toEqual([
      { id: second.id, name: second.name, version: 1, tokens: expect.any(Number) },
      { id: first.id, name: first.name, version: 1, tokens: expect.any(Number) },
    ]);
    for (const su of trace.skills_used) expect(su.tokens).toBeGreaterThan(0);
    expect(trace.prompt_assembly.skills).toContain('SECOND-RULE');
    expect(trace.log.some((l: { msg: string }) => l.msg.startsWith('Loaded 2 skill(s)'))).toBe(true);

    const [row] = await db.select().from(t.agentRuns).where(and(eq(t.agentRuns.id, runId)));
    expect(row!.status).toBe('done');
    await app.close();
  });
});
