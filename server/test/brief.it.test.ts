import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { eq } from 'drizzle-orm';
import type {
  BlastResponse,
  PrDetail,
  RepoRef,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { BriefRepository } from '../src/modules/brief/repository.js';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';
import { MockEmbedder, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[brief] Docker not available — skipping integration tests.');
}

const SUMMARY = 'Adds a Redis rate limiter.';
const ANSWER = {
  summary: SUMMARY,
  risks: [
    {
      kind: 'security',
      title: 'Auth surface touched',
      explanation: 'e',
      severity: 'high',
      file_refs: ['src/middleware/ratelimit.ts:24-30'],
    },
  ],
  review_focus: [{ file: 'src/config.ts', line: 12, reason: 'live key' }],
};

const BLAST: BlastResponse = {
  summary: '1 symbol, 1 caller',
  changed_symbols: [{ name: 'rateLimit', file: 'src/middleware/ratelimit.ts', kind: 'function' }],
  downstream: [
    {
      symbol: 'rateLimit',
      callers: [{ name: 'start', file: 'src/server.ts', line: 88 }],
      endpoints_affected: [],
      crons_affected: [],
    },
  ],
  impacted_endpoints: [],
  degraded: false,
  reason: null,
};

/** Counts structured calls; can fail, answer something else, or hold its answer. */
class Stub extends MockLLMProvider {
  requests: StructuredRequest<unknown>[] = [];
  failure: Error | null = null;
  hold: Promise<void> | null = null;

  constructor(id: 'openai' | 'openrouter', answer: unknown = ANSWER) {
    super(id, { structured: answer });
  }

  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.requests.push(req as StructuredRequest<unknown>);
    await this.hold;
    if (this.failure) throw this.failure;
    return super.completeStructured(req);
  }

  get userMessage(): string {
    return this.requests.at(-1)!.messages[1]!.content as string;
  }
}

class OfflineGitHub extends MockGitHubClient {
  override async getPullRequest(_repo: RepoRef, _n: number): Promise<PrDetail> {
    throw new Error('offline');
  }
}

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe' }).toString();

d('PR Why + Risk Brief (Testcontainers pg)', () => {
  let pg: PgFixture;
  let work: string;
  let git: SimpleGitClient;
  let workspaceId: string;
  let llm: Stub;
  let openrouter: Stub;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    work = await mkdtemp(join(tmpdir(), 'dd-brief-it-'));
    git = new SimpleGitClient(work);
    const clone = git.clonePathFor({ owner: 'acme', name: 'docs' });
    await mkdir(clone, { recursive: true });
    run(clone, 'init', '-q', '-b', 'main');
    run(clone, 'config', 'user.email', 't@example.com');
    run(clone, 'config', 'user.name', 't');
    run(clone, 'config', 'commit.gpgsign', 'false');
    for (const path of ['docs/b.md', 'Specs/a.md', 'docs/c.md', 'docs/z.md']) {
      await mkdir(dirname(join(clone, path)), { recursive: true });
      await writeFile(join(clone, path), `Rules of ${path}`);
    }
    run(clone, 'add', '.');
    run(clone, 'commit', '-q', '-m', 'init');
  });
  afterAll(async () => {
    await pg?.stop();
    if (work) await rm(work, { recursive: true, force: true });
  });
  beforeEach(() => {
    llm = new Stub('openai');
    openrouter = new Stub('openrouter');
  });

  async function makeApp(o: { github?: MockGitHubClient; rateLimit?: boolean } = {}) {
    const github = o.github ?? new MockGitHubClient();
    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git,
        github,
        llm: { openai: llm, openrouter },
        blast: { forPull: async () => BLAST },
      },
      ...(o.rateLimit ? { rateLimit: true } : {}),
    });
    return app;
  }
  type App = Awaited<ReturnType<typeof buildApp>>;

  async function makeRepo(o: { wsId?: string; clone?: boolean } = {}) {
    const name = o.clone ? 'docs' : `brief-repo-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({
        workspaceId: o.wsId ?? workspaceId,
        owner: 'acme',
        name,
        fullName: `acme/${name}`,
        clonePath: o.clone ? git.clonePathFor({ owner: 'acme', name }) : null,
      })
      .returning();
    return repo!;
  }

  /** The standard PR: two stored files, head `abc123`. */
  async function makePr(
    o: { repoId?: string; wsId?: string; body?: string; files?: boolean } = {},
  ) {
    const wsId = o.wsId ?? workspaceId;
    const repoId = o.repoId ?? (await makeRepo({ wsId })).id;
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: wsId,
        repoId,
        number: ++seq,
        title: 'Add rate limiting',
        author: 'marisa.koch',
        branch: 'feat/rl',
        base: 'main',
        headSha: 'abc123',
        additions: 84,
        deletions: 4,
        filesCount: 2,
        status: 'needs_review',
        body: o.body ?? 'Add rate limiting to the public API.',
      })
      .returning();
    if (o.files !== false) {
      await pg.handle.db.insert(t.prFiles).values([
        {
          prId: pr!.id,
          path: 'src/config.ts',
          additions: 4,
          deletions: 0,
          patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  HUNK_BODY_7f3: 1,\n   redisUrl: x,',
        },
        {
          prId: pr!.id,
          path: 'src/middleware/ratelimit.ts',
          additions: 80,
          deletions: 4,
          patch: '@@ -1,4 +1,40 @@\n+HUNK_BODY_7f3',
        },
      ]);
    }
    return pr!.id;
  }

  const get = (app: App, prId: string) =>
    app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
  /** No body, as the client sends it. */
  const generate = (app: App, prId: string, remoteAddress?: string) =>
    app.inject({
      method: 'POST',
      url: `/pulls/${prId}/brief`,
      ...(remoteAddress ? { remoteAddress } : {}),
    });
  const rowsOf = (prId: string) =>
    pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, prId));

  it('generates with one request, stores one row and reads it back (AC-1, AC-8, AC-9)', async () => {
    const github = new MockGitHubClient();
    const app = await makeApp({ github });
    const prId = await makePr();
    expect((await get(app, prId)).json()).toEqual({
      brief: null,
      stale: false,
      generating: false,
    });

    const res = await generate(app, prId);
    expect(res.statusCode).toBe(200);
    const { brief } = res.json();
    expect(brief).toMatchObject({
      summary: SUMMARY,
      review_focus: ANSWER.review_focus,
      head_sha: 'abc123',
      provider: 'openai',
      model: 'gpt-4.1',
      history: { history: [] },
    });
    expect(brief.risks.risks).toHaveLength(1);
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]!.maxRetries).toBe(0);
    const sent = llm.requests[0]!.messages.map((m) => m.content).join('\n');
    expect(sent).toContain('src/config.ts');
    expect(sent).toContain('+4');
    expect(sent).not.toContain('HUNK_BODY_7f3');
    expect(await rowsOf(prId)).toHaveLength(1);

    for (let i = 0; i < 2; i++) {
      expect((await get(app, prId)).json()).toEqual({ brief, stale: false, generating: false });
    }
    expect(llm.requests).toHaveLength(1);
    expect(github.issueRequests).toEqual([]);

    await pg.handle.db
      .update(t.pullRequests)
      .set({ headSha: 'def456' })
      .where(eq(t.pullRequests.id, prId));
    const after = (await get(app, prId)).json();
    expect(after.stale).toBe(true);
    expect(after.brief.head_sha).toBe('abc123');

    // A regeneration replaces the one row.
    expect((await generate(app, prId)).json().brief.head_sha).toBe('def456');
    expect(await rowsOf(prId)).toHaveLength(1);
    await app.close();
  });

  it('uses the Settings risk_brief model (AC-2)', async () => {
    const app = await makeApp();
    const prId = await makePr();
    await pg.handle.db.insert(t.settings).values({
      workspaceId,
      key: 'feature_models',
      value: { risk_brief: { provider: 'openrouter', model: 'z-ai/glm-4.7-flash' } },
    });
    try {
      const { brief } = (await generate(app, prId)).json();
      expect(llm.requests).toHaveLength(0);
      expect(openrouter.requests[0]).toMatchObject({
        model: 'z-ai/glm-4.7-flash',
        reasoning: 'off',
        maxTokens: 3000,
      });
      expect(brief).toMatchObject({ provider: 'openrouter', model: 'z-ai/glm-4.7-flash' });
    } finally {
      await pg.handle.db.delete(t.settings).where(eq(t.settings.key, 'feature_models'));
    }
    await app.close();
  });

  it('never derives an intent, and passes a stored one even when old (AC-5)', async () => {
    const app = await makeApp();
    const prId = await makePr({ body: '' });
    const first = (await generate(app, prId)).json().brief;
    expect(first.missing_inputs).toEqual(expect.arrayContaining(['intent', 'description']));
    expect(first.intent).toBeNull();
    expect(llm.requests).toHaveLength(1);
    expect(openrouter.requests).toHaveLength(0);

    await pg.handle.db
      .insert(t.prIntent)
      .values({ prId, intent: 'Throttle abusive clients', headSha: 'old999' });
    const second = (await generate(app, prId)).json().brief;
    expect(llm.userMessage).toContain('Throttle abusive clients');
    expect(second.intent).toMatchObject({ intent: 'Throttle abusive clients' });
    await app.close();
  });

  it('keeps the previous brief when the answer is unusable (AC-7)', async () => {
    llm = new Stub('openai', { ...ANSWER, summary: 'old' });
    const app = await makeApp();
    const prId = await makePr();
    expect((await generate(app, prId)).statusCode).toBe(200);

    const expectKept = async (stub: Stub) => {
      const res = await generate(app, prId);
      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({
        error: { code: 'brief_generation_failed', message: "Couldn't generate the brief." },
      });
      expect((await get(app, prId)).json().brief.summary).toBe('old');
      expect(stub.requests).toHaveLength(1);
    };
    // The service is one per app, so the stubs change behaviour in place.
    llm.requests = [];
    llm.failure = new Error('response failed schema validation: empty content (length)');
    await expectKept(llm);
    await app.close();

    llm = new Stub('openai', { risks: [] });
    const invalid = await makeApp();
    const res = await generate(invalid, prId);
    expect(res.statusCode).toBe(502);
    expect(llm.requests).toHaveLength(1);
    expect((await get(invalid, prId)).json().brief.summary).toBe('old');
    await invalid.close();
  });

  it('409 while generating, and 409 without stored files (AC-10, AC-12)', async () => {
    const app = await makeApp();
    const prId = await makePr();
    let release!: () => void;
    llm.hold = new Promise<void>((resolve) => (release = resolve));
    // `inject` is lazy: `then` sends the request.
    const running = generate(app, prId).then((r) => r);
    await expect.poll(() => llm.requests.length).toBe(1);

    const second = await generate(app, prId);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('brief_in_progress');
    expect((await get(app, prId)).json()).toMatchObject({ brief: null, generating: true });
    release();
    expect((await running).statusCode).toBe(200);
    expect((await get(app, prId)).json().generating).toBe(false);
    expect(llm.requests).toHaveLength(1);

    const empty = await generate(app, await makePr({ files: false }));
    expect(empty.statusCode).toBe(409);
    expect(empty.json().error.code).toBe('brief_no_files');
    expect(llm.requests).toHaveLength(1);
    await app.close();
  });

  it('404 for a PR of another workspace, without any outside request (AC-11)', async () => {
    const github = new MockGitHubClient();
    const app = await makeApp({ github });
    const [other] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: `other-${seq++}` })
      .returning();
    const foreign = await makePr({ wsId: other!.id, body: 'Fixes #12' });
    expect((await get(app, foreign)).statusCode).toBe(404);
    expect((await generate(app, foreign)).statusCode).toBe(404);
    expect(llm.requests).toHaveLength(0);
    expect(github.issueRequests).toEqual([]);
    await app.close();
  });

  it('looks a repository up only within its workspace', async () => {
    const [repo] = await pg.handle.db.select().from(t.repos);
    const store = new BriefRepository(pg.handle.db);
    expect(await store.findRepo(repo!.workspaceId, repo!.id)).toMatchObject({
      id: repo!.id,
      owner: repo!.owner,
      name: repo!.name,
    });
    expect(await store.findRepo(randomUUID(), repo!.id)).toBeUndefined();
  });

  it('rate-limits generate per client IP (AC-21)', async () => {
    const app = await makeApp({ rateLimit: true });
    const prId = await makePr();
    for (let i = 0; i < 5; i++) {
      expect((await generate(app, prId, '10.0.0.1')).statusCode).toBe(200);
    }
    expect((await generate(app, prId, '10.0.0.1')).statusCode).toBe(429);
    expect(llm.requests).toHaveLength(5);
    await app.close();
  });

  it('sends attached documents in the user-defined order (AC-22)', async () => {
    const app = await makeApp();
    const repo = await makeRepo({ clone: true });
    const post = async (url: string, payload: Record<string, unknown>) => {
      const res = await app.inject({ method: 'POST', url, payload });
      expect(res.statusCode).toBeLessThan(300);
      return res.json();
    };
    const attach = async (kind: 'agents' | 'skills', id: string, paths: string[]) => {
      const res = await app.inject({
        method: 'PUT',
        url: `/repos/${repo.id}/context/attachments/${kind}/${id}`,
        payload: { paths },
      });
      expect(res.statusCode).toBe(200);
    };
    const agent = await post('/agents', {
      name: 'A',
      provider: 'openai',
      model: 'gpt-4.1',
      system_prompt: 'p',
    });
    const linked = await post('/skills', { name: 'brief-s', type: 'rubric', body: '# Rule' });
    const unlinked = await post('/skills', { name: 'brief-u', type: 'rubric', body: '# Rule' });
    await post(`/agents/${agent.id}/skills`, { skill_ids: [linked.id] });
    await attach('agents', agent.id, ['docs/b.md']);
    await attach('skills', linked.id, ['Specs/a.md', 'docs/c.md']);
    await attach('skills', unlinked.id, ['docs/z.md', 'docs/b.md']);

    const order = ['docs/b.md', 'Specs/a.md', 'docs/c.md', 'docs/z.md'];
    const { brief } = (await generate(app, await makePr({ repoId: repo.id }))).json();
    expect(brief.inputs.specs.map((s: { path: string }) => s.path)).toEqual(order);
    expect(brief.inputs.specs.map((s: { status: string }) => s.status)).toEqual(
      order.map(() => 'sent'),
    );
    const at = order.map((path) => llm.userMessage.indexOf(`Path: ${path}`));
    expect(at.every((i) => i > 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));

    await pg.handle.db.update(t.repos).set({ clonePath: null }).where(eq(t.repos.id, repo.id));
    const uncloned = (await generate(app, await makePr({ repoId: repo.id }))).json().brief;
    expect(uncloned.missing_inputs).toContain('specs');
    await app.close();
  });

  it('reads a stored value of another shape as no brief (AC-23)', async () => {
    const app = await makeApp();
    const prId = await makePr();
    await pg.handle.db.insert(t.prBrief).values({ prId, json: { foo: 1 } });
    const res = await get(app, prId);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false, generating: false });
    await app.close();
  });

  it('removes the brief with its PR (AC-24)', async () => {
    const app = await makeApp();
    const prId = await makePr();
    await generate(app, prId);
    expect(await rowsOf(prId)).toHaveLength(1);
    await pg.handle.db.delete(t.pullRequests).where(eq(t.pullRequests.id, prId));
    expect(await rowsOf(prId)).toHaveLength(0);
    await app.close();
  });

  it('saves the head SHA on the PR detail refresh, not when offline (AC-25)', async () => {
    const headOf = async (prId: string) => {
      const [row] = await pg.handle.db
        .select()
        .from(t.pullRequests)
        .where(eq(t.pullRequests.id, prId));
      return row!.headSha;
    };
    const prId = await makePr();

    const offline = await makeApp({ github: new OfflineGitHub() });
    await generate(offline, prId);
    expect((await offline.inject({ method: 'GET', url: `/pulls/${prId}` })).statusCode).toBe(200);
    expect(await headOf(prId)).toBe('abc123');
    expect((await get(offline, prId)).json().stale).toBe(false);
    await offline.close();

    const online = await makeApp({
      github: new MockGitHubClient({ detail: { head_sha: 'def456' } }),
    });
    expect((await online.inject({ method: 'GET', url: `/pulls/${prId}` })).statusCode).toBe(200);
    expect(await headOf(prId)).toBe('def456');
    expect((await get(online, prId)).json().stale).toBe(true);
    await online.close();
  });
});
