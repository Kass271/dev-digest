import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { GitClient } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[eval-cases] Docker not available — skipping integration tests.');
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
const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  key: 1,\n   redisUrl: x,';

type Expectation = { kind: string; file: string; start_line: unknown; end_line?: number };
const body = (over: Record<string, unknown> = {}) => ({
  owner_kind: 'agent',
  name: 'stripe-key-leak',
  input_diff: DIFF,
  expected_output: [{ kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 }],
  ...over,
});
const exp = (e: Partial<Expectation> = {}) => [
  { kind: 'must_find', file: 'src/config.ts', start_line: 11, ...e },
];

d('Eval cases (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceId: string;
  let agentId: string;
  let otherAgentId: string;
  let foreignAgentId: string;
  let foreignWsId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const mkAgent = async (wsId: string, name: string) =>
      (
        await db
          .insert(t.agents)
          .values({ workspaceId: wsId, name, provider: 'openai', model: 'm', systemPrompt: 'p' })
          .returning()
      )[0]!.id;
    agentId = await mkAgent(workspaceId, 'Eval A');
    otherAgentId = await mkAgent(workspaceId, 'Eval B');
    const [w2] = await db.insert(t.workspaces).values({ name: 'W2-evals' }).returning();
    foreignWsId = w2!.id;
    foreignAgentId = await mkAgent(w2!.id, 'Foreign');
    const git = {
      diff: async () => {
        throw new Error('no clone');
      },
    } as unknown as GitClient;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { embedder: new MockEmbedder(), git },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const post = (agent: string, payload: unknown) =>
    app.inject({ method: 'POST', url: `/agents/${agent}/eval-cases`, payload: payload as object });
  const list = async (agent: string) =>
    (await app.inject({ method: 'GET', url: `/agents/${agent}/eval-cases` })).json();

  async function makePr(withPatch: boolean) {
    const db = pg.handle.db;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: `ev-${seq}`, fullName: `acme/ev-${seq}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: ++seq,
        title: 'Add config',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'abc',
        status: 'needs_review',
        body: 'Adds the config.',
      })
      .returning();
    if (withPatch) {
      await db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/config.ts', patch: PATCH });
    }
    return pr!;
  }

  async function makeFinding(
    pr: { id: string },
    o: { agent?: string | null; accepted?: boolean; dismissed?: boolean; wsId?: string } = {},
  ) {
    const db = pg.handle.db;
    const [rev] = await db
      .insert(t.reviews)
      .values({
        workspaceId: o.wsId ?? workspaceId,
        prId: pr.id,
        agentId: o.agent === undefined ? agentId : o.agent,
        kind: 'review',
      })
      .returning();
    const [f] = await db
      .insert(t.findings)
      .values({
        reviewId: rev!.id,
        file: 'src/config.ts',
        startLine: 11,
        endLine: 11,
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key',
        rationale: 'r',
        confidence: 0.9,
        acceptedAt: o.accepted ? new Date() : null,
        dismissedAt: o.dismissed ? new Date() : null,
      })
      .returning();
    return f!;
  }
  const draft = (id: string) =>
    app.inject({ method: 'POST', url: `/findings/${id}/eval-case-draft` });

  it('AC-15: creates a case (201) and rejects every invalid shape with its code', async () => {
    const ok = await post(agentId, body());
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ name: 'stripe-key-leak', owner_kind: 'agent', owner_id: agentId });

    const code = async (payload: unknown, status: number) => {
      const r = await post(agentId, payload);
      expect(r.statusCode).toBe(status);
      return r.json().error?.code as string | undefined;
    };
    expect(await code(body({ name: 'Stripe-Key-Leak' }), 409)).toBe('duplicate_case_name');
    expect(await code(body({ name: 'c1', input_diff: 'hello' }), 422)).toBe('invalid_diff');
    expect(
      await code(body({ name: 'c2', expected_output: exp({ file: 'nope.ts' }) }), 422),
    ).toBe('expectation_file_not_in_diff');
    expect(await code(body({ name: 'c3', expected_output: exp({ start_line: 90 }) }), 422)).toBe(
      'expectation_outside_diff',
    );
    expect(
      await code(body({ name: 'c4', expected_output: exp({ kind: 'must_not_flag', start_line: 90 }) }), 201),
    ).toBeUndefined();
    expect(await code(body({ name: 'c5', owner_kind: 'skill' }), 422)).toBe('unsupported_owner_kind');
    expect(
      await code(body({ name: 'c6', expected_output: exp({ start_line: 11, end_line: 10 }) }), 422),
    ).toBe('invalid_line_range');
    expect(await code(body({ name: 'c7', input_diff: 'x'.repeat(100_001) }), 422)).toBe('diff_too_large');
    expect(
      await code(body({ name: 'c8', expected_output: Array(21).fill(exp()[0]) }), 422),
    ).toBe('too_many_expectations');
    expect(await code(body({ name: '   ' }), 422)).toBe('name_required');
    expect(await code(body({ name: 'x'.repeat(81) }), 422)).toBe('name_too_long');
    expect(await code({ ...body(), name: undefined }, 422)).toBe('validation_error');
    expect(await code(body({ name: 'c9', expected_output: 'x' }), 422)).toBe('validation_error');
    expect(await code(body({ name: 'c10', expected_output: exp({ start_line: 1.5 }) }), 422)).toBe(
      'validation_error',
    );
    // nothing saved by any rejection: stripe-key-leak and c4 only
    expect((await list(agentId)).map((c: { name: string }) => c.name).sort()).toEqual([
      'c4',
      'stripe-key-leak',
    ]);
  });

  it('AC-15: the 51st case is too_many_cases', async () => {
    for (let i = 0; i < 50; i++) {
      await pg.handle.db.insert(t.evalCases).values({
        workspaceId,
        agentId: otherAgentId,
        ownerKind: 'agent',
        ownerId: otherAgentId,
        name: `bulk-${i}`,
        inputDiff: DIFF,
        expectedOutput: [],
      });
    }
    const r = await post(otherAgentId, body({ name: 'one-too-many' }));
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('too_many_cases');
  });

  it('IF-3 / IF-4: update keeps its own name, rejects another case name; delete removes', async () => {
    const a = (await post(agentId, body({ name: 'upd-a' }))).json();
    const b = (await post(agentId, body({ name: 'upd-b' }))).json();
    const same = await app.inject({
      method: 'PUT',
      url: `/eval-cases/${a.id}`,
      payload: body({ name: 'UPD-A', notes: 'n' }),
    });
    expect(same.statusCode).toBe(200);
    expect(same.json()).toMatchObject({ name: 'UPD-A', notes: 'n' });
    const clash = await app.inject({
      method: 'PUT',
      url: `/eval-cases/${b.id}`,
      payload: body({ name: 'upd-a' }),
    });
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error.code).toBe('duplicate_case_name');
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${b.id}` })).json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${b.id}` })).statusCode).toBe(404);
  });

  it('AC-16: list shows the latest result status and finding count; never_run otherwise', async () => {
    const db = pg.handle.db;
    const c1 = (await post(agentId, body({ name: 'ac16-c1' }))).json();
    const c2 = (await post(agentId, body({ name: 'ac16-c2' }))).json();
    const [run] = await db
      .insert(t.evalSuiteRuns)
      .values({
        workspaceId,
        agentId,
        scope: 'all',
        status: 'completed',
        config: {},
        datasetVersion: 'v',
        casesTotal: 1,
      })
      .returning();
    const result = (finishedAt: Date, status: 'passed' | 'failed', n: number) => ({
      runId: run!.id,
      caseId: c1.id,
      caseName: 'ac16-c1',
      snapshot: {},
      status,
      findings: Array(n).fill({ file: 'a' }),
      finishedAt,
    });
    await db.insert(t.evalCaseResults).values([
      result(new Date(Date.now() - 60_000), 'failed', 0),
      result(new Date(), 'passed', 1),
    ]);
    const items = await list(agentId);
    const i1 = items.find((c: { id: string }) => c.id === c1.id);
    const i2 = items.find((c: { id: string }) => c.id === c2.id);
    expect(i1).toMatchObject({ status: 'passed', got: 1 });
    expect(i1.last_ran_at).not.toBeNull();
    expect(i2).toMatchObject({ status: 'never_run', got: null, last_ran_at: null });
    // sorted by name
    const names = items.map((c: { name: string }) => c.name.toLowerCase());
    expect(names).toEqual([...names].sort());
  });

  it('AC-28: deleting a case leaves its stored results untouched', async () => {
    const db = pg.handle.db;
    const c = (await post(agentId, body({ name: 'ac28' }))).json();
    const [run] = await db
      .insert(t.evalSuiteRuns)
      .values({ workspaceId, agentId, scope: 'case', status: 'completed', config: {}, datasetVersion: 'v', casesTotal: 1 })
      .returning();
    await db
      .insert(t.evalCaseResults)
      .values({ runId: run!.id, caseId: c.id, caseName: 'ac28', snapshot: {}, status: 'passed' });
    await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` });
    const rows = await db.select().from(t.evalCaseResults).where(eq(t.evalCaseResults.runId, run!.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.caseName).toBe('ac28');
  });

  it('AC-17: another workspace gets 404 for IF-1..IF-5 and nothing changes', async () => {
    const db = pg.handle.db;
    const [fc] = await db
      .insert(t.evalCases)
      .values({
        workspaceId: foreignWsId,
        agentId: foreignAgentId,
        ownerKind: 'agent',
        ownerId: foreignAgentId,
        name: 'foreign',
        inputDiff: DIFF,
        expectedOutput: [],
      })
      .returning();
    const pr = await makePr(true);
    const ff = await makeFinding(pr, { wsId: foreignWsId, accepted: true });
    expect((await app.inject({ method: 'GET', url: `/agents/${foreignAgentId}/eval-cases` })).statusCode).toBe(404);
    expect((await post(foreignAgentId, body({ name: 'x' }))).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'PUT', url: `/eval-cases/${fc!.id}`, payload: body({ name: 'hijack' }) })).statusCode,
    ).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${fc!.id}` })).statusCode).toBe(404);
    expect((await draft(ff.id)).statusCode).toBe(404);
    const [after] = await db.select().from(t.evalCases).where(eq(t.evalCases.id, fc!.id));
    expect(after!.name).toBe('foreign');
  });

  it('AC-18: draft of an accepted finding; nothing is persisted', async () => {
    const pr = await makePr(true);
    const f = await makeFinding(pr, { accepted: true });
    const before = (await list(agentId)).length;
    const r = await draft(f.id);
    expect(r.statusCode).toBe(200);
    const dr = r.json();
    expect(dr).toMatchObject({
      owner_id: agentId,
      name: 'hardcoded-stripe-secret-key',
      source_finding_id: f.id,
      warnings: [],
      input_meta: { title: 'Add config', description: 'Adds the config.' },
    });
    expect(dr.expected_output).toEqual([
      {
        kind: 'must_find',
        file: 'src/config.ts',
        start_line: 11,
        end_line: 11,
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key',
      },
    ]);
    expect(dr.input_diff).toContain('+++ b/src/config.ts');
    expect((await list(agentId)).length).toBe(before);
    // the draft saves as-is
    expect((await post(agentId, { ...dr, owner_kind: 'agent' })).statusCode).toBe(201);
  });

  it('AC-19: dismissed, untriaged, missing agent, missing diff, repeated name', async () => {
    const pr = await makePr(true);
    const dismissed = await makeFinding(pr, { dismissed: true });
    expect((await draft(dismissed.id)).json().expected_output[0].kind).toBe('must_not_flag');

    const untriaged = await makeFinding(pr);
    const u = await draft(untriaged.id);
    expect(u.statusCode).toBe(409);
    expect(u.json().error.code).toBe('finding_not_triaged');

    const orphan = await makeFinding(pr, { accepted: true, agent: null });
    const o = await draft(orphan.id);
    expect(o.statusCode).toBe(409);
    expect(o.json().error.code).toBe('agent_missing');

    const bare = await makePr(false);
    const [fresh] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: 'Fresh', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    const noDiff = await makeFinding(bare, { accepted: true, agent: fresh!.id });
    const n = await draft(noDiff.id);
    expect(n.statusCode).toBe(200);
    expect(n.json()).toMatchObject({ input_diff: '', warnings: ['diff_unavailable'] });

    // first draft saved under the slug, the second draft gets -2
    const first = (await draft(noDiff.id)).json();
    expect((await post(fresh!.id, { ...first, input_diff: DIFF, owner_kind: 'agent' })).statusCode).toBe(201);
    expect((await draft(noDiff.id)).json().name).toBe(`${first.name}-2`);
  });

  it('AC-41 support: deleting an agent removes its cases', async () => {
    const db = pg.handle.db;
    const [ag] = await db
      .insert(t.agents)
      .values({ workspaceId, name: 'Doomed', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    await post(ag!.id, body({ name: 'doomed-case' }));
    await db.delete(t.agents).where(eq(t.agents.id, ag!.id));
    const rows = await db.select().from(t.evalCases).where(eq(t.evalCases.agentId, ag!.id));
    expect(rows).toHaveLength(0);
  });
});
