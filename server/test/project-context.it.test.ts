import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { ProjectContextRepository } from '../src/modules/project-context/repository.js';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';
import { MockEmbedder } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[project-context] Docker not available — skipping integration tests.');
}

const SECRET = 'TOP-SECRET-OUTSIDE-CLONE';
const RATE_LIMITS = 'Rate limits: 100 rpm';

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

/** A committed fixture repo at `<root>/<owner>/<name>`; returns its HEAD. */
async function makeRepo(
  dir: string,
  files: Record<string, string>,
  links: Record<string, string> = {},
): Promise<string> {
  await mkdir(dir, { recursive: true });
  run(dir, 'init', '-q', '-b', 'main');
  run(dir, 'config', 'user.email', 't@example.com');
  run(dir, 'config', 'user.name', 't');
  run(dir, 'config', 'core.symlinks', 'true');
  run(dir, 'config', 'commit.gpgsign', 'false');
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  for (const [path, target] of Object.entries(links)) await symlink(target, join(dir, path));
  run(dir, 'add', '.');
  run(dir, 'commit', '-q', '-m', 'init');
  return run(dir, 'rev-parse', 'HEAD');
}

/**
 * Project context (Testcontainers pg + real git clones): listing, content, path
 * rejection, save validation and budget, workspace isolation, cascades.
 */
d('Project context (Testcontainers pg)', () => {
  let pg: PgFixture;
  let work: string;
  let git: SimpleGitClient;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let w1: string;
  let w2: string;
  /** The workspace the next request runs in. */
  let current: string;
  let head: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    w1 = ws!.id;
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    w2 = other!.id;
    current = w1;
    const [user] = await pg.handle.db.select().from(t.users);
    const userId = user!.id;

    work = await mkdtemp(join(tmpdir(), 'dd-project-context-'));
    git = new SimpleGitClient(work);
    await mkdir(join(work, 'acme'), { recursive: true });
    await writeFile(join(work, 'acme', '.env'), SECRET);

    // The listing fixture (AC-1), with an untracked file and a tracked symlink.
    const listing = git.clonePathFor({ owner: 'acme', name: 'listing' });
    head = await makeRepo(
      listing,
      {
        'README.MD': '# readme\n',
        'docs/a.md': 'a'.repeat(1200),
        'docs/huge.md': 'h'.repeat(3 * 1024 * 1024),
        'docs/specs/s.md': 's'.repeat(800),
        'src/x.ts': 'export {};\n',
      },
      { 'docs/link.md': '../../.env' },
    );
    await mkdir(join(listing, 'tmp'));
    await writeFile(join(listing, 'tmp', 'n.md'), 'untracked\n');

    await makeRepo(git.clonePathFor({ owner: 'acme', name: 'budget' }), {
      'docs/a.md': RATE_LIMITS,
      'docs/b.md': 'b'.repeat(2000),
      'docs/big.md': 'g'.repeat(60_001),
      'docs/huge.md': 'h'.repeat(3 * 1024 * 1024),
      'docs/k.md': 'k'.repeat(1001),
      'docs/near.md': 'n'.repeat(59_000),
    });

    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git,
        auth: {
          currentUser: async () => ({ id: userId, email: 'you@local', name: 'You' }),
          currentWorkspace: async () => ({ id: current, name: 'ws' }),
        },
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    if (work) await rm(work, { recursive: true, force: true });
  });

  let seq = 0;
  const uniq = (p: string) => `${p}-${seq++}`;

  /** A repo row pointing at the fixture `acme/<fixture>`; `null` = not cloned. */
  async function addRepo(fixture: string | null, workspaceId = w1): Promise<string> {
    const name = fixture ?? uniq('nocl');
    // (workspace, owner, name) is unique and the clone is found by owner/name.
    const [existing] = await pg.handle.db.select().from(t.repos).where(eq(t.repos.name, name));
    if (existing && existing.workspaceId === workspaceId) return existing.id;
    const [row] = await pg.handle.db
      .insert(t.repos)
      .values({
        workspaceId,
        owner: 'acme',
        name,
        fullName: `acme/${name}`,
        clonePath: fixture ? git.clonePathFor({ owner: 'acme', name: fixture }) : null,
      })
      .returning();
    return row!.id;
  }

  async function createAgent(name = uniq('Agent')): Promise<{ id: string; version: number }> {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'p' },
    });
    expect(res.statusCode).toBe(201);
    return res.json();
  }

  async function createSkill(): Promise<{ id: string; version: number }> {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: uniq('skill'), type: 'rubric', body: '# Rule' },
    });
    expect(res.statusCode).toBe(201);
    return res.json();
  }

  async function link(agentId: string, skillIds: string[]) {
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: skillIds },
    });
    expect(res.statusCode).toBe(200);
  }

  const get = (repoId: string, tail: string) =>
    app.inject({ method: 'GET', url: `/repos/${repoId}/context/${tail}` });
  const content = (repoId: string, path: string) =>
    get(repoId, `documents/content?path=${encodeURIComponent(path)}`);
  const put = (repoId: string, kind: 'agents' | 'skills', id: string, paths: string[]) =>
    app.inject({
      method: 'PUT',
      url: `/repos/${repoId}/context/attachments/${kind}/${id}`,
      payload: { paths },
    });

  type Attachments = {
    agents: { agent_id: string; paths: string[] }[];
    skills: { skill_id: string; paths: string[] }[];
  };
  const attachments = async (repoId: string): Promise<Attachments> =>
    (await get(repoId, 'attachments')).json();

  it('lists tracked Markdown at HEAD with sizes and source labels (AC-1)', async () => {
    const repoId = await addRepo('listing');
    const res = await get(repoId, 'documents');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      commit_sha: head,
      truncated: false,
      documents: [
        { path: 'README.MD', chars: 9, source: null, used_by_agents: 0 },
        { path: 'docs/a.md', chars: 1200, source: 'docs', used_by_agents: 0 },
        { path: 'docs/huge.md', chars: null, source: 'docs', used_by_agents: 0 },
        { path: 'docs/specs/s.md', chars: 800, source: 'specs', used_by_agents: 0 },
      ],
    });
  });

  it('keeps a raw git error out of the response', async () => {
    const repoId = await addRepo('listing');
    const spy = vi
      .spyOn(git, 'listFiles')
      .mockRejectedValueOnce(new Error('fatal: /srv/clones/acme/listing: index file corrupt'));
    const res = await get(repoId, 'documents');
    spy.mockRestore();
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toEqual({
      code: 'external_service_error',
      message: 'Could not read the repository clone',
    });
    expect(res.body).not.toContain('/srv/clones');
  });

  it('answers 409 repo_not_cloned without a clone (AC-3)', async () => {
    const repoId = await addRepo(null);
    for (const res of [await get(repoId, 'documents'), await content(repoId, 'docs/a.md')]) {
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('repo_not_cloned');
    }
  });

  it('returns a document with its size and commit (AC-4)', async () => {
    const repoId = await addRepo('budget');
    const res = await content(repoId, 'docs/a.md');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ path: 'docs/a.md', chars: 20, text: RATE_LIMITS });
    expect(res.json().commit_sha).toMatch(/^[0-9a-f]{40}$/);
  });

  it('rejects traversal, non-Markdown, NUL and symlink paths on read and save (AC-5)', async () => {
    const repoId = await addRepo('listing');
    const agent = await createAgent();
    const cases: [string, number, string, string][] = [
      // path, IF-2 status, IF-2 code, IF-4 code
      ['../secret.md', 422, 'invalid_path', 'invalid_path'],
      ['/etc/x.md', 422, 'invalid_path', 'invalid_path'],
      ['src/x.ts', 422, 'invalid_path', 'invalid_path'],
      ['docs/a\u0000.md', 422, 'invalid_path', 'invalid_path'],
      ['docs/link.md', 404, 'document_not_found', 'unknown_document'],
    ];
    for (const [path, status, readCode, saveCode] of cases) {
      const read = await content(repoId, path);
      expect(read.statusCode, path).toBe(status);
      expect(read.json().error.code, path).toBe(readCode);
      expect(read.body).not.toContain(SECRET);

      const save = await put(repoId, 'agents', agent.id, [path]);
      expect(save.statusCode, path).toBe(422);
      expect(save.json().error.code, path).toBe(saveCode);
      expect(save.body).not.toContain(SECRET);
    }
    expect((await attachments(repoId)).agents).toEqual([]);
  });

  it('rejects a skill save that puts another agent over budget (AC-13)', async () => {
    const repoId = await addRepo('budget');
    const x = await createAgent(uniq('X'));
    const y = await createAgent(uniq('Y'));
    const s = await createSkill();
    await link(x.id, [s.id]);
    await link(y.id, [s.id]);
    expect((await put(repoId, 'agents', x.id, ['docs/near.md'])).statusCode).toBe(200);

    const res = await put(repoId, 'skills', s.id, ['docs/k.md']);
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({
      code: 'context_budget_exceeded',
      details: { agent_id: x.id, chars: 60_001, limit: 60_000 },
    });
    expect((await attachments(repoId)).skills.find((r) => r.skill_id === s.id)).toBeUndefined();
    await put(repoId, 'agents', x.id, []);
  });

  it('rejects an invalid agent save with its code and stores nothing (AC-14)', async () => {
    const repoId = await addRepo('budget');
    const a = await createAgent();
    const cases: [string[], string, Record<string, unknown> | undefined][] = [
      [['docs/big.md'], 'context_budget_exceeded', { agent_id: a.id, chars: 60_001 }],
      [['docs/huge.md'], 'document_unreadable', { path: 'docs/huge.md' }],
      [['docs/nope.md'], 'unknown_document', { paths: ['docs/nope.md'] }],
      [['docs/a.md', 'docs/a.md'], 'duplicate_paths', undefined],
    ];
    for (const [paths, code, details] of cases) {
      const res = await put(repoId, 'agents', a.id, paths);
      expect(res.statusCode, code).toBe(422);
      expect(res.json().error.code).toBe(code);
      if (details) expect(res.json().error.details).toMatchObject(details);
      expect((await attachments(repoId)).agents.find((r) => r.agent_id === a.id)).toBeUndefined();
    }
  });

  it('replaces the set without bumping versions; reports effective sizes (AC-15)', async () => {
    const repoId = await addRepo('budget');
    const agent = await createAgent();
    const skill = await createSkill();
    await link(agent.id, [skill.id]);
    const version = async (url: string) =>
      (await app.inject({ method: 'GET', url })).json().version as number;
    const agentVersion = await version(`/agents/${agent.id}`);
    const skillVersion = await version(`/skills/${skill.id}`);

    expect((await put(repoId, 'agents', agent.id, ['docs/a.md'])).statusCode).toBe(200);
    expect((await put(repoId, 'agents', agent.id, ['docs/b.md'])).statusCode).toBe(200);
    expect((await put(repoId, 'skills', skill.id, ['docs/k.md'])).statusCode).toBe(200);

    expect(await version(`/agents/${agent.id}`)).toBe(agentVersion);
    expect(await version(`/skills/${skill.id}`)).toBe(skillVersion);
    expect((await attachments(repoId)).agents.find((r) => r.agent_id === agent.id)).toMatchObject({
      paths: ['docs/b.md'],
      effective_count: 2,
      effective_chars: 3001,
    });
  });

  it('is 404 across workspaces and never counts foreign agents (AC-28)', async () => {
    const repoId = await addRepo('budget');
    const agent = await createAgent();
    const skill = await createSkill();
    current = w2;
    const foreignAgent = await createAgent();
    const calls = [
      () => get(repoId, 'documents'),
      () => content(repoId, 'docs/a.md'),
      () => get(repoId, 'attachments'),
      () => put(repoId, 'agents', agent.id, ['docs/a.md']),
      () => put(repoId, 'skills', skill.id, ['docs/a.md']),
    ];
    for (const call of calls) expect((await call()).statusCode).toBe(404);
    // Own repo, foreign target.
    const ownRepo = await addRepo(null, w2);
    expect((await put(ownRepo, 'agents', agent.id, [])).statusCode).toBe(404);
    expect((await put(ownRepo, 'skills', skill.id, [])).statusCode).toBe(404);
    current = w1;
    expect((await put(repoId, 'agents', foreignAgent.id, ['docs/a.md'])).statusCode).toBe(404);

    const usedBy = async () =>
      (await get(repoId, 'documents'))
        .json()
        .documents.find((doc: { path: string }) => doc.path === 'docs/a.md').used_by_agents;
    const before = await usedBy();
    // A W2 row against W1's repo, which the API cannot create.
    await pg.handle.db
      .insert(t.agentContextDocs)
      .values({ workspaceId: w2, repoId, agentId: foreignAgent.id, path: 'docs/a.md', position: 0 });
    expect(await usedBy()).toBe(before);
    expect((await attachments(repoId)).agents.map((r) => r.agent_id)).not.toContain(
      foreignAgent.id,
    );
  });

  it('serialises concurrent replaces of one target', async () => {
    const repository = new ProjectContextRepository(pg.handle.db);
    const repoId = await addRepo('budget');
    const agent = await createAgent();
    const skill = await createSkill();
    const paths = ['docs/a.md', 'docs/b.md'];
    for (let round = 0; round < 5; round++) {
      // From an empty set, unlocked replaces delete nothing and collide on insert.
      await repository.replaceAgentAttachments(w1, repoId, agent.id, []);
      await repository.replaceSkillAttachments(w1, repoId, skill.id, []);
      await Promise.all(
        Array.from({ length: 4 }, () => [
          repository.replaceAgentAttachments(w1, repoId, agent.id, paths),
          repository.replaceSkillAttachments(w1, repoId, skill.id, paths),
        ]).flat(),
      );
    }
    const agentRows = await repository.agentAttachmentsForAgent(w1, repoId, agent.id);
    expect(agentRows.map((r) => r.path).sort()).toEqual(paths);
    const skillRows = await repository.skillAttachments(w1, repoId);
    expect(skillRows.filter((r) => r.targetId === skill.id)).toHaveLength(paths.length);
  });

  it('removes attachment rows when the agent, skill or repo is deleted (AC-29)', async () => {
    const repoId = await addRepo('budget');
    const [second] = await pg.handle.db
      .insert(t.repos)
      .values({
        workspaceId: w1,
        owner: 'other',
        name: 'r2',
        fullName: 'other/r2',
        clonePath: null,
      })
      .returning();
    const agent = await createAgent();
    const kept = await createAgent();
    const skill = await createSkill();
    expect((await put(repoId, 'agents', agent.id, ['docs/a.md'])).statusCode).toBe(200);
    expect((await put(repoId, 'skills', skill.id, ['docs/a.md'])).statusCode).toBe(200);
    // r2 has no clone, so its row is inserted directly.
    await pg.handle.db
      .insert(t.agentContextDocs)
      .values({ workspaceId: w1, repoId: second!.id, agentId: kept.id, path: 'docs/a.md', position: 0 });

    for (const url of [`/agents/${agent.id}`, `/skills/${skill.id}`, `/repos/${second!.id}`]) {
      expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(200);
    }

    const left = await attachments(repoId);
    expect(left.agents.map((r) => r.agent_id)).not.toContain(agent.id);
    expect(left.skills.map((r) => r.skill_id)).not.toContain(skill.id);
    const { agentContextDocs: ad, skillContextDocs: sd } = t;
    const db = pg.handle.db;
    expect(await db.select().from(ad).where(eq(ad.agentId, agent.id))).toEqual([]);
    expect(await db.select().from(sd).where(eq(sd.skillId, skill.id))).toEqual([]);
    expect(await db.select().from(ad).where(eq(ad.repoId, second!.id))).toEqual([]);
  });

  it('counts agents using a document directly or via an enabled skill, once (AC-32)', async () => {
    const repoId = await addRepo('budget');
    await pg.handle.db.delete(t.agentContextDocs);
    await pg.handle.db.delete(t.skillContextDocs);
    const [r2] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: w1, owner: 'other', name: 'r3', fullName: 'other/r3' })
      .returning();
    const [a, b, c, e, dOnly] = [
      await createAgent(),
      await createAgent(),
      await createAgent(),
      await createAgent(),
      await createAgent(),
    ];
    const s = await createSkill();
    const disabled = await createSkill();
    const off = await app.inject({
      method: 'PUT',
      url: `/skills/${disabled.id}`,
      payload: { enabled: false },
    });
    expect(off.json().enabled).toBe(false);
    await link(b.id, [s.id]);
    await link(c.id, [disabled.id]);
    await link(e.id, [s.id]);
    for (const res of [
      await put(repoId, 'agents', a.id, ['docs/a.md']),
      await put(repoId, 'agents', e.id, ['docs/a.md']),
      await put(repoId, 'skills', s.id, ['docs/a.md']),
      await put(repoId, 'skills', disabled.id, ['docs/a.md']),
    ]) {
      expect(res.statusCode).toBe(200);
    }
    await pg.handle.db
      .insert(t.agentContextDocs)
      .values({ workspaceId: w1, repoId: r2!.id, agentId: dOnly.id, path: 'docs/a.md', position: 0 });

    const docs = (await get(repoId, 'documents')).json().documents;
    expect(docs.find((doc: { path: string }) => doc.path === 'docs/a.md').used_by_agents).toBe(3);
  });

  it('rejects an oversized own set of an unused skill (AC-38)', async () => {
    const repoId = await addRepo('budget');
    const skill = await createSkill();
    const res = await put(repoId, 'skills', skill.id, ['docs/big.md']);
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({
      code: 'context_budget_exceeded',
      details: { agent_id: null, chars: 60_001, limit: 60_000 },
    });
    expect((await attachments(repoId)).skills.find((r) => r.skill_id === skill.id)).toBeUndefined();
  });
});
