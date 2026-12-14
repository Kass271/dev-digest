import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Writable } from 'node:stream';
import type { Review, RunTrace, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { intentMock } from './helpers/intent.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';
import { MockEmbedder, MockLLMProvider } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[project-context-run] Docker not available — skipping integration tests.');
}

const MARKER = 'ZEBRA-7731';

const REVIEW_FIXTURE: Review = {
  verdict: 'approve',
  summary: 'Fine.',
  score: 90,
  findings: [],
};

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

/** A committed fixture repo at `dir`; returns its HEAD. */
async function makeRepo(dir: string, files: Record<string, string>): Promise<string> {
  await mkdir(dir, { recursive: true });
  run(dir, 'init', '-q', '-b', 'main');
  run(dir, 'config', 'user.email', 't@example.com');
  run(dir, 'config', 'user.name', 't');
  run(dir, 'config', 'commit.gpgsign', 'false');
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  run(dir, 'add', '.');
  run(dir, 'commit', '-q', '-m', 'init');
  return run(dir, 'rev-parse', 'HEAD');
}

/** A review model that fails after the prompt was built. */
class FailingLLM extends MockLLMProvider {
  override async completeStructured<T>(_req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    throw new Error('model unavailable');
  }
}

/**
 * Project context in review runs (Testcontainers pg + real git clone): what
 * reaches the prompt, what the trace records, and what stays out of the logs.
 */
d('Project context in review runs (Testcontainers pg)', () => {
  let pg: PgFixture;
  let work: string;
  let git: SimpleGitClient;
  let workspaceId: string;
  let head: string;
  let seq = 0;
  const uniq = (p: string) => `${p}-${seq++}`;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    work = await mkdtemp(join(tmpdir(), 'dd-project-context-run-'));
    git = new SimpleGitClient(work);
    head = await makeRepo(git.clonePathFor({ owner: 'acme', name: 'run' }), {
      'docs/a.md': 'Rate limits: 100 rpm',
      'docs/c.md': 'Use UTC everywhere.',
      'docs/d.md': 'Only for the disabled skill.',
      'docs/e.md': 'Only for the other repository.',
      'docs/marker.md': `The code word is ${MARKER}.`,
    });
  });

  afterAll(async () => {
    await pg?.stop();
    if (work) await rm(work, { recursive: true, force: true });
  });

  async function makeApp(o: { llm?: MockLLMProvider; logStream?: Writable } = {}) {
    const llm = o.llm ?? new MockLLMProvider('openai', { structured: REVIEW_FIXTURE });
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    const app = await buildApp({
      config: o.logStream ? { ...config, logLevel: 'debug' } : config,
      db: pg.handle.db,
      ...(o.logStream ? { logStream: o.logStream } : {}),
      overrides: {
        embedder: new MockEmbedder(),
        git,
        llm: { openai: llm, openrouter: intentMock() },
      },
    });
    return { app, llm };
  }

  type App = Awaited<ReturnType<typeof buildApp>>;

  async function addRepo(cloned: boolean): Promise<string> {
    // The clone is found by owner/name, so the cloned repo must be `acme/run`.
    const name = cloned ? 'run' : uniq('nocl');
    const [row] = await pg.handle.db
      .insert(t.repos)
      .values({
        workspaceId,
        owner: cloned ? 'acme' : 'other',
        name,
        fullName: `${cloned ? 'acme' : 'other'}/${name}`,
        clonePath: cloned ? git.clonePathFor({ owner: 'acme', name: 'run' }) : null,
      })
      .onConflictDoNothing()
      .returning();
    if (row) return row.id;
    const rows = await pg.handle.db.select().from(t.repos);
    return rows.find((r) => r.fullName === 'acme/run')!.id;
  }

  async function addPr(repoId: string): Promise<string> {
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: ++seq,
        title: 'Add rate limiting',
        author: 'marisa.koch',
        branch: 'feat/rl',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
        body: 'Add rate limiting.',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/config.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -10,2 +10,3 @@\n   port: 3000,\n+  rpm: 100,\n   redisUrl: x,',
    });
    return pr!.id;
  }

  async function createAgent(app: App): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: uniq('Agent'), provider: 'openai', model: 'gpt-4.1', system_prompt: 'p' },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id;
  }

  async function createSkill(app: App, name: string): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name, type: 'rubric', body: '# Rule' },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id;
  }

  const attach = (repoId: string, agentId: string, paths: string[]) =>
    pg.handle.db
      .insert(t.agentContextDocs)
      .values(paths.map((path, position) => ({ workspaceId, repoId, agentId, path, position })));

  async function review(app: App, prId: string, agentId: string) {
    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${prId}/review`,
      payload: { agentId },
    });
    expect(res.statusCode).toBe(200);
    const runId: string = res.json().runs[0].run_id;
    const [row] = await waitForPrRuns(pg.handle.db, prId, { expected: 1 });
    // The trace is written after the run row turns terminal.
    let trace: RunTrace | undefined;
    for (let i = 0; i < 200 && !trace; i++) {
      const got = await app.inject({ method: 'GET', url: `/runs/${runId}/trace` });
      if (got.statusCode === 200) trace = got.json();
      else await new Promise((r) => setTimeout(r, 25));
    }
    return { runId, status: row!.status, trace: trace! };
  }

  const userMessage = (llm: MockLLMProvider) => {
    const call = llm.calls.find((c) => c.method === 'completeStructured')!;
    const { messages } = call.req as StructuredRequest<unknown>;
    return messages.find((m) => m.role === 'user')!.content;
  };

  it('sends the effective documents once each and records them (AC-19)', async () => {
    const { app, llm } = await makeApp();
    const repoId = await addRepo(true);
    const [r2] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'other', name: 'r2', fullName: 'other/r2' })
      .returning();
    const agentId = await createAgent(app);
    // The seeded skill of that name.
    const skills = (await app.inject({ method: 'GET', url: '/skills' })).json() as {
      id: string;
      name: string;
    }[];
    const rubric = skills.find((s) => s.name === 'pr-quality-rubric')!.id;
    const disabled = await createSkill(app, uniq('disabled'));
    await app.inject({ method: 'PUT', url: `/skills/${disabled}`, payload: { enabled: false } });
    const linked = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [rubric, disabled] },
    });
    expect(linked.statusCode).toBe(200);
    await attach(repoId, agentId, ['docs/a.md']);
    await attach(r2!.id, agentId, ['docs/e.md']);
    await pg.handle.db.insert(t.skillContextDocs).values(
      [
        [rubric, 'docs/c.md'],
        [rubric, 'docs/a.md'],
        [disabled, 'docs/d.md'],
      ].map(([skillId, path], position) => ({
        workspaceId,
        repoId,
        skillId: skillId!,
        path: path!,
        position,
      })),
    );

    const { status, trace } = await review(app, await addPr(repoId), agentId);
    expect(status).toBe('done');

    const user = userMessage(llm);
    expect(user).toContain('## Project context');
    expect(user.match(/^### docs\/.*$/gm)).toEqual(['### docs/a.md', '### docs/c.md']);
    expect(user).not.toContain('Only for the');

    const context = trace.project_context!;
    expect(context.commit_sha).toBe(head);
    expect(context.budget_chars).toBe(60_000);
    expect(context.skipped).toEqual([]);
    expect(context.included.map((doc) => doc.path)).toEqual(['docs/a.md', 'docs/c.md']);
    expect(context.included[0]).toMatchObject({
      chars: 20,
      via_agent: true,
      via_skills: ['pr-quality-rubric'],
    });
    expect(context.included[0]!.tokens).toBeGreaterThan(0);
    expect(context.included[0]!.sent_text).toContain('### docs/a.md\n<untrusted');
    for (const doc of context.included) expect(user).toContain(doc.sent_text);
    expect(trace.specs_read).toEqual(['docs/a.md', 'docs/c.md']);
    await app.close();
  });

  it('skips a missing document and finishes the run (AC-20)', async () => {
    const { app } = await makeApp();
    const repoId = await addRepo(true);
    const agentId = await createAgent(app);
    await attach(repoId, agentId, ['docs/a.md', 'docs/gone.md']);

    const { status, trace } = await review(app, await addPr(repoId), agentId);
    expect(status).toBe('done');
    expect(trace.project_context!.skipped).toEqual([{ path: 'docs/gone.md', reason: 'missing' }]);
    expect(trace.specs_read).toEqual(['docs/a.md']);
    expect(trace.log.map((l) => l.msg)).toContain(
      'Warning: project document docs/gone.md skipped (missing)',
    );
    await app.close();
  });

  it('skips every attachment of a repository without a clone (AC-20)', async () => {
    const { app, llm } = await makeApp();
    const repoId = await addRepo(false);
    const agentId = await createAgent(app);
    await attach(repoId, agentId, ['docs/a.md', 'docs/c.md']);

    const { status, trace } = await review(app, await addPr(repoId), agentId);
    expect(status).toBe('done');
    expect(userMessage(llm)).not.toContain('## Project context');
    expect(trace.project_context).toMatchObject({
      commit_sha: null,
      included: [],
      skipped: [
        { path: 'docs/a.md', reason: 'not_cloned' },
        { path: 'docs/c.md', reason: 'not_cloned' },
      ],
    });
    expect(trace.specs_read).toEqual([]);
    await app.close();
  });

  it('logs counts only: no document text in pino or SSE (AC-27)', async () => {
    let output = '';
    const logStream = new Writable({
      write(chunk, _enc, done) {
        output += String(chunk);
        done();
      },
    });
    const { app, llm } = await makeApp({ logStream });
    const repoId = await addRepo(true);
    const agentId = await createAgent(app);
    await attach(repoId, agentId, ['docs/marker.md']);

    const { runId, status } = await review(app, await addPr(repoId), agentId);
    expect(status).toBe('done');
    expect(userMessage(llm)).toContain(MARKER);

    const events = app.container.runBus.buffer(runId);
    const line = /Loaded 1 project document \(~[\d,]+ tokens per call\)/;
    expect(events.some((e) => line.test(e.msg))).toBe(true);
    expect(output).toMatch(line);
    expect(JSON.stringify(events)).not.toContain(MARKER);
    expect(output).not.toContain(MARKER);
    await app.close();
  });

  it('keeps the project context on a failed run, and omits it when nothing is attached', async () => {
    const { app } = await makeApp({ llm: new FailingLLM('openai') });
    const repoId = await addRepo(true);
    const agentId = await createAgent(app);
    await attach(repoId, agentId, ['docs/a.md']);
    const failed = await review(app, await addPr(repoId), agentId);
    expect(failed.status).toBe('failed');
    expect(failed.trace.project_context!.included.map((doc) => doc.path)).toEqual(['docs/a.md']);
    expect(failed.trace.specs_read).toEqual(['docs/a.md']);
    await app.close();

    const ok = await makeApp();
    const bare = await review(ok.app, await addPr(repoId), await createAgent(ok.app));
    expect(bare.status).toBe('done');
    expect(bare.trace.project_context).toBeUndefined();
    expect(bare.trace.specs_read).toEqual([]);
    expect(bare.trace.log.some((l) => /project (document|context)/.test(l.msg))).toBe(false);
    await ok.app.close();
  });
});
