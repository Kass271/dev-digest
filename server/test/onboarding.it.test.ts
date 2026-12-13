import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { StructuredRequest, StructuredResult } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { IndexState, RepoIntel } from '../src/modules/repo-intel/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const NARRATIVE = {
  architecture: { body: 'A Fastify API.', diagram: 'flowchart LR\n  A --> B' },
  critical_notes: [{ path: 'src/server.ts', note: 'Entry point.' }],
  reading_why: [{ path: 'src/server.ts', why: 'Start here.' }],
  run_steps: ['pnpm install', 'pnpm dev'],
  first_tasks: [{ title: 'Add a health probe', scope: 'src/api/', complexity: 'low' }],
};

/** Counts structured calls; can fail, or hold its answer until released. */
class Stub extends MockLLMProvider {
  requests: StructuredRequest<unknown>[] = [];
  failure: Error | null = null;
  hold: Promise<void> | null = null;

  constructor() {
    super('openrouter', { structured: NARRATIVE });
  }

  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.requests.push(req as StructuredRequest<unknown>);
    await this.hold;
    if (this.failure) throw this.failure;
    return super.completeStructured(req);
  }
}

d('Onboarding Tour (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let clone: string;
  let llm: Stub;
  /** What the stubbed index reports. */
  let index: { sha: string; top: string[] };

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    clone = await mkdtemp(join(tmpdir(), 'onb-it-'));
    await mkdir(join(clone, 'src/api'), { recursive: true });
    await writeFile(join(clone, 'README.md'), '# Payments\n\npnpm install\n');
    await writeFile(join(clone, 'package.json'), '{"scripts":{"dev":"tsx src/server.ts"}}');
  });
  afterAll(async () => {
    await pg?.stop();
    await rm(clone, { recursive: true, force: true });
  });
  beforeEach(() => {
    llm = new Stub();
    index = { sha: 'c0ffee1', top: ['src/server.ts', 'src/db.ts'] };
  });

  function makeApp(extra: { rateLimit?: boolean } = {}) {
    const repoIntel = {
      getIndexState: async (): Promise<IndexState> => ({
        repoId: '',
        status: 'full',
        filesIndexed: 12,
        filesSkipped: 0,
        durationMs: 1,
        lastIndexedSha: index.sha,
        indexerVersion: 1,
        updatedAt: new Date(),
      }),
      getTopFilesByRank: async () => index.top,
      getFileRank: async (_id: string, paths: string[]) =>
        paths.map((path, i) => ({ path, percentile: 90 - i })),
      getCriticalPaths: async () => [['src/server.ts', 'src/db.ts']],
      getRepoMap: async () => ({ text: 'src/server.ts: main()', tokens: 5, cached: true }),
    } as unknown as RepoIntel;
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), repoIntel, llm: { openrouter: llm } },
      ...extra,
    });
  }
  type App = Awaited<ReturnType<typeof makeApp>>;

  let seq = 0;
  async function makeRepo(wsId = workspaceId, clonePath: string | null = clone) {
    const name = `onb-repo-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'acme', name, fullName: `acme/${name}`, clonePath })
      .returning();
    return repo!;
  }

  const get = (app: App, repoId: string) =>
    app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` });
  /** No body, as the client sends it. */
  const generate = (app: App, repoId: string, remoteAddress?: string) =>
    app.inject({
      method: 'POST',
      url: `/repos/${repoId}/onboarding/generate`,
      ...(remoteAddress ? { remoteAddress } : {}),
    });
  const rowsOf = (repoId: string) =>
    pg.handle.db.select().from(t.onboarding).where(eq(t.onboarding.repoId, repoId));

  it('generates all five sections with one request and serves them back (AC-1)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    const res = await generate(app, repo.id);
    expect(res.statusCode).toBe(200);
    const { tour } = res.json();
    expect(tour).toMatchObject({
      repo_id: repo.id,
      files_indexed: 12,
      architecture_overview: { body: 'A Fastify API.' },
      how_to_run: { steps: ['pnpm install', 'pnpm dev'] },
      first_tasks: { tasks: [{ scope: 'src/api/' }] },
    });
    expect(tour.critical_paths.files).toHaveLength(2);
    expect(tour.guided_reading.files).toHaveLength(2);
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]!.maxRetries).toBe(0);
    expect((await get(app, repo.id)).json()).toEqual({
      tour,
      generating: false,
      index_changed: false,
    });
    await app.close();
  });

  it('uses the Settings model, else the registry default (AC-9)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    await generate(app, repo.id);
    expect(llm.requests[0]!.model).toBe('deepseek/deepseek-v4-flash');

    await pg.handle.db.insert(t.settings).values({
      workspaceId,
      key: 'feature_models',
      value: { onboarding: { provider: 'openrouter', model: 'test/model-x' } },
    });
    const { tour } = (await generate(app, repo.id)).json();
    expect(llm.requests[1]!.model).toBe('test/model-x');
    expect(tour).toMatchObject({ provider: 'openrouter', model: 'test/model-x' });
    await pg.handle.db.delete(t.settings).where(eq(t.settings.key, 'feature_models'));
    await app.close();
  });

  it('a failed generation answers a generic 502 and keeps the stored tour (AC-11)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    const first = (await generate(app, repo.id)).json().tour;

    for (const failure of [
      new Error('upstream said no: sk-secret'),
      new Error('response failed schema validation'),
    ]) {
      llm.failure = failure;
      const before = llm.requests.length;
      const res = await generate(app, repo.id);
      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({
        error: {
          code: 'onboarding_generation_failed',
          message: "Couldn't generate the onboarding tour.",
        },
      });
      expect(llm.requests).toHaveLength(before + 1);
      expect((await get(app, repo.id)).json().tour).toEqual(first);
    }
    await app.close();
  });

  it('409 repo_not_indexed without a clone or ranked files (AC-12)', async () => {
    const app = await makeApp();
    const noClone = await makeRepo(workspaceId, null);
    const unranked = await makeRepo();
    for (const [repo, top] of [
      [noClone, ['src/server.ts']],
      [unranked, []],
    ] as const) {
      index.top = [...top];
      const res = await generate(app, repo.id);
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('repo_not_indexed');
    }
    expect(llm.requests).toHaveLength(0);
    await app.close();
  });

  it('refuses a second generation while one runs (AC-13)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    let release!: () => void;
    llm.hold = new Promise<void>((resolve) => (release = resolve));
    // `inject` is lazy: `then` sends the request.
    const running = generate(app, repo.id).then((r) => r);
    await expect.poll(() => llm.requests.length).toBe(1);

    const second = await generate(app, repo.id);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('onboarding_in_progress');
    expect(llm.requests).toHaveLength(1);
    expect((await get(app, repo.id)).json()).toMatchObject({ tour: null, generating: true });

    release();
    expect((await running).statusCode).toBe(200);
    const after = (await get(app, repo.id)).json();
    expect(after.generating).toBe(false);
    expect(after.tour.repo_id).toBe(repo.id);
    await app.close();
  });

  it('404 for a repository of another workspace (AC-14)', async () => {
    const app = await makeApp();
    const [other] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: `other-${seq++}` })
      .returning();
    const foreign = await makeRepo(other!.id);
    expect((await get(app, foreign.id)).statusCode).toBe(404);
    expect((await generate(app, foreign.id)).statusCode).toBe(404);
    expect(llm.requests).toHaveLength(0);
    await app.close();
  });

  it('a stored value of the old shape reads as no tour (AC-16)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    await pg.handle.db.insert(t.onboarding).values({
      repoId: repo.id,
      json: { sections: [{ kind: 'overview', title: 'x', body: 'y', links: [] }] },
    });
    const res = await get(app, repo.id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ tour: null, generating: false, index_changed: false });
    await app.close();
  });

  it('keeps one tour per repository and removes it with the repository (AC-32)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    const first = (await generate(app, repo.id)).json().tour;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = (await generate(app, repo.id)).json().tour;
    expect(second.generated_at).not.toBe(first.generated_at);

    const rows = await rowsOf(repo.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.generatedAt.toISOString()).toBe(second.generated_at);
    await pg.handle.db.delete(t.repos).where(eq(t.repos.id, repo.id));
    expect(await rowsOf(repo.id)).toHaveLength(0);
    await app.close();
  });

  it('rate-limits generate per client IP (AC-34)', async () => {
    const app = await makeApp({ rateLimit: true });
    const repo = await makeRepo();
    for (let i = 0; i < 5; i++) {
      expect((await generate(app, repo.id, '10.0.0.1')).statusCode).toBe(200);
    }
    expect((await generate(app, repo.id, '10.0.0.1')).statusCode).toBe(429);
    expect(llm.requests).toHaveLength(5);
    expect((await generate(app, repo.id, '10.0.0.2')).statusCode).toBe(200);
    await app.close();
  });

  it('flags a tour whose index moved, only when both SHAs are known (AC-35)', async () => {
    const app = await makeApp();
    const repo = await makeRepo();
    expect((await get(app, repo.id)).json().index_changed).toBe(false);

    expect((await generate(app, repo.id)).json().tour.indexed_sha).toBe('c0ffee1');
    for (const [sha, changed] of [
      ['c0ffee1', false],
      ['beef002', true],
      ['', false],
    ] as const) {
      index.sha = sha;
      expect((await get(app, repo.id)).json().index_changed).toBe(changed);
    }

    index.sha = '';
    expect((await generate(app, repo.id)).json().tour.indexed_sha).toBeNull();
    index.sha = 'beef002';
    expect((await get(app, repo.id)).json().index_changed).toBe(false);
    await app.close();
  });
});
