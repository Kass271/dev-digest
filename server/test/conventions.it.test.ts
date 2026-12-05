import { Writable } from 'node:stream';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import type { StructuredRequest } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const USERS_TS = `export async function getUser(id: string) {
  const user = await db.users.find(id);
  if (!user) throw new NotFoundError('User not found');
  return user;
}
`;
const ORDERS_TS = `export async function listOrders(userId: string) {
  const orders = await db.orders.findMany({ userId });
  return orders;
}
`;

/** Two-step fixture: one grounded convention, one hallucinated path, one fake snippet. */
const EXTRACTION = {
  conventions: [
    { rule: 'Use async/await instead of .then() chains.', evidence_path: 'src/users.ts', evidence_snippet: 'const user = await db.users.find(id);', confidence: 0.9 },
    { rule: 'Throw NotFoundError for missing records.', evidence_path: 'src/users.ts', evidence_snippet: "if (!user)   throw new NotFoundError('User not found');", confidence: 1.4 },
    { rule: 'Invented file.', evidence_path: 'src/ghost.ts', evidence_snippet: 'const x = 1;', confidence: 0.8 },
    { rule: 'Invented snippet.', evidence_path: 'src/orders.ts', evidence_snippet: 'orders.forEach(sendEmail)', confidence: 0.7 },
  ],
};

/**
 * Conventions (Testcontainers pg): extract → grounding gate → accept/edit/reject
 * → `repo-conventions` skill versions; re-scan keeps accepted; tenancy; 409 when
 * not indexed; the Settings → Models override is the model used.
 */
d('Conventions (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let clone: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    clone = await mkdtemp(join(tmpdir(), 'conv-'));
    await mkdir(join(clone, 'src'));
    await writeFile(join(clone, 'src/users.ts'), USERS_TS);
    await writeFile(join(clone, 'src/orders.ts'), ORDERS_TS);
  });
  afterAll(async () => {
    await pg?.stop();
    await rm(clone, { recursive: true, force: true });
  });

  let llm: MockLLMProvider;
  function makeApp(samples: string[] = ['src/users.ts', 'src/orders.ts'], logStream?: NodeJS.WritableStream) {
    llm = new MockLLMProvider('anthropic', {
      structuredBySchema: {
        ConventionFileSelection: { paths: ['src/users.ts', 'src/orders.ts', '../../etc/passwd'] },
        ConventionExtraction: EXTRACTION,
      },
    });
    const repoIntel = { getConventionSamples: async () => samples } as unknown as RepoIntel;
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test', ...(logStream ? { LOG_LEVEL: 'debug' } : {}) } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      ...(logStream ? { logStream } : {}),
      overrides: { git: new MockGitClient(), repoIntel, llm: { anthropic: llm } },
    });
  }

  let seq = 0;
  async function makeRepo(wsId = workspaceId, clonePath: string | null = clone) {
    const name = `conv-repo-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'acme', name, fullName: `acme/${name}`, clonePath })
      .returning();
    return repo!;
  }

  beforeAll(async () => {
    // Settings → Models → Conventions = anthropic/claude-test (the default is openai).
    await pg.handle.db.insert(t.settings).values({
      workspaceId,
      key: 'feature_models',
      value: { conventions: { provider: 'anthropic', model: 'claude-test' } },
    });
  });

  it('extract: uses the Settings model, keeps only grounded candidates, clamps confidence', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    const res = await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` });
    expect(res.statusCode).toBe(200);
    const list = res.json();
    expect(list.map((c: { rule: string }) => c.rule).sort()).toEqual([
      'Throw NotFoundError for missing records.',
      'Use async/await instead of .then() chains.',
    ]);
    expect(list.every((c: { confidence: number }) => c.confidence <= 1)).toBe(true);

    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    expect(calls).toHaveLength(2);
    for (const c of calls) expect((c.req as StructuredRequest<unknown>).model).toBe('claude-test');
    // the file contents reach the model wrapped as untrusted data
    const step2 = (calls[1]!.req as StructuredRequest<unknown>).messages[1]!.content;
    expect(step2).toContain('<untrusted source="file:src/users.ts">');
    expect(step2).not.toContain('passwd');
    await app.close();
  });

  it('logs content-free prompt.assembled records (file_list, file:<path>) for both LLM calls', async () => {
    const lines: Record<string, any>[] = [];
    const stream = new Writable({
      write(chunk, _e, cb) {
        for (const l of chunk.toString().split('\n').filter(Boolean)) lines.push(JSON.parse(l));
        cb();
      },
    });
    const app = await makeApp(undefined, stream);
    const repo = await makeRepo();
    const res = await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` });
    expect(res.statusCode).toBe(200);
    const recs = lines.filter((l) => l.event === 'prompt.assembled');
    expect(recs).toHaveLength(2);
    expect(recs.every((r) => r.feature === 'conventions' && r.model === 'claude-test' && r.correlationId === r.reqId)).toBe(true);
    expect(recs[0]!.sections.map((x: { name: string }) => x.name)).toEqual(['system', 'file_list']);
    expect(recs[1]!.sections.map((x: { name: string }) => x.name)).toEqual(['system', 'file:src/users.ts', 'file:src/orders.ts']);
    const dump = JSON.stringify(lines);
    for (const marker of [USERS_TS.trim().split('\n')[1]!.trim(), ORDERS_TS.trim().split('\n')[1]!.trim()]) {
      expect(dump).not.toContain(marker);
    }
    await app.close();
  });

  it('accept builds repo-conventions (v1 → v2), edit + reject work, re-scan keeps accepted', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    const list = (await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` })).json();
    const [a, b] = list as { id: string; rule: string }[];

    const edited = (await app.inject({ method: 'PATCH', url: `/conventions/${a!.id}`, payload: { rule: 'Always use async/await.' } })).json();
    expect(edited.rule).toBe('Always use async/await.');

    const acc1 = (await app.inject({ method: 'POST', url: `/conventions/${a!.id}/accept` })).json();
    expect(acc1).toMatchObject({ skill_name: 'repo-conventions', convention: { accepted: true } });
    const v1 = acc1.skill_version as number;

    const acc2 = (await app.inject({ method: 'POST', url: `/conventions/${b!.id}/accept` })).json();
    expect(acc2.skill_version).toBe(v1 + 1);
    const skill = (await app.inject({ method: 'GET', url: `/skills/${acc2.skill_id}` })).json();
    expect(skill).toMatchObject({ source: 'extracted', type: 'convention', enabled: true, needs_vetting: false });
    expect(skill.body).toContain('Always use async/await.');
    expect(skill.body).toContain(`## acme/${repo.name}`);
    expect(skill.evidence_files).toContain('src/users.ts');

    // re-scan: accepted ones stay, nothing duplicated
    const again = (await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` })).json();
    expect(again.filter((c: { accepted: boolean }) => c.accepted)).toHaveLength(2);

    const rejectTarget = again.find((c: { accepted: boolean }) => !c.accepted);
    expect((await app.inject({ method: 'DELETE', url: `/conventions/${rejectTarget.id}` })).json()).toEqual({ ok: true });
    const after = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/conventions` })).json();
    expect(after.find((c: { id: string }) => c.id === rejectTarget.id)).toBeUndefined();
    await app.close();
  });

  it('editing or rejecting an ACCEPTED convention rebuilds repo-conventions (new version)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    const list = (await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` })).json();
    const [a, b] = list as { id: string }[];
    await app.inject({ method: 'POST', url: `/conventions/${a!.id}/accept` });
    const accB = (await app.inject({ method: 'POST', url: `/conventions/${b!.id}/accept` })).json();
    const v = accB.skill_version as number;

    await app.inject({ method: 'PATCH', url: `/conventions/${a!.id}`, payload: { rule: 'Edited accepted rule.' } });
    let skill = (await app.inject({ method: 'GET', url: `/skills/${accB.skill_id}` })).json();
    expect(skill.version).toBe(v + 1);
    expect(skill.body).toContain('Edited accepted rule.');

    await app.inject({ method: 'DELETE', url: `/conventions/${a!.id}` });
    skill = (await app.inject({ method: 'GET', url: `/skills/${accB.skill_id}` })).json();
    expect(skill.version).toBe(v + 2);
    expect(skill.body).not.toContain('Edited accepted rule.');
    const versions = (await app.inject({ method: 'GET', url: `/skills/${accB.skill_id}/versions` })).json();
    expect(versions[0].note).toBe('Removed: Edited accepted rule.');

    // whitespace-only edit is rejected
    expect((await app.inject({ method: 'PATCH', url: `/conventions/${b!.id}`, payload: { rule: '   ' } })).statusCode).toBe(422);
    await app.close();
  });

  it('409 repo_not_indexed when the repo has no clone or no ranked files', async () => {
    const app = await makeApp([]);
    const noClone = await makeRepo(workspaceId, null);
    const r1 = await app.inject({ method: 'POST', url: `/repos/${noClone.id}/conventions/extract` });
    expect(r1.statusCode).toBe(409);
    expect(r1.json().error.code).toBe('repo_not_indexed');
    const unindexed = await makeRepo();
    const r2 = await app.inject({ method: 'POST', url: `/repos/${unindexed.id}/conventions/extract` });
    expect(r2.statusCode).toBe(409);
    await app.close();
  });

  it('workspace isolation: another workspace’s repo and conventions → 404', async () => {
    const app = await makeApp();
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const foreignRepo = await makeRepo(other!.id);
    const [foreignConv] = await pg.handle.db
      .insert(t.conventions)
      .values({ workspaceId: other!.id, repoId: foreignRepo.id, rule: 'x', confidence: 0.5 })
      .returning();
    expect((await app.inject({ method: 'POST', url: `/repos/${foreignRepo.id}/conventions/extract` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/repos/${foreignRepo.id}/conventions` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: `/conventions/${foreignConv!.id}`, payload: { rule: 'y' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/conventions/${foreignConv!.id}/accept` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/conventions/${foreignConv!.id}` })).statusCode).toBe(404);
    const [still] = await pg.handle.db.select().from(t.conventions).where(eq(t.conventions.id, foreignConv!.id));
    expect(still).toMatchObject({ rule: 'x', accepted: false });
    await app.close();
  });
});
