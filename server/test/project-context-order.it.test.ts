import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { Review, RunTrace, StructuredRequest } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { intentMock } from './helpers/intent.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { createDb } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { ProjectContextRepository } from '../src/modules/project-context/repository.js';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';
import { MockEmbedder, MockLLMProvider } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[project-context-order] Docker not available — skipping integration tests.');
}

const REVIEW_FIXTURE: Review = { verdict: 'approve', summary: 'Fine.', score: 90, findings: [] };

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

async function makeRepo(dir: string, files: Record<string, string>): Promise<void> {
  await mkdir(dir, { recursive: true });
  run(dir, 'init', '-q', '-b', 'main');
  run(dir, 'config', 'user.email', 't@example.com');
  run(dir, 'config', 'user.name', 't');
  run(dir, 'config', 'commit.gpgsign', 'false');
  await commit(dir, files);
}

async function commit(dir: string, files: Record<string, string>): Promise<void> {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  run(dir, 'add', '-A');
  run(dir, 'commit', '-q', '-m', 'change');
}

/** The user's document order: stored, returned, and used by review runs. */
d('Project context document order (Testcontainers pg)', () => {
  let pg: PgFixture;
  let work: string;
  let git: SimpleGitClient;
  let llm: MockLLMProvider;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceId: string;
  let repoId: string;
  let seq = 0;
  const uniq = (p: string) => `${p}-${seq++}`;
  const clone = () => git.clonePathFor({ owner: 'acme', name: 'order' });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    work = await mkdtemp(join(tmpdir(), 'dd-project-context-order-'));
    git = new SimpleGitClient(work);
    const names = ['a', 'b', 'c', 'm', 'y', 'z', 'mid', 'big', 'small'];
    await makeRepo(clone(), Object.fromEntries(names.map((n) => [`docs/${n}.md`, `Doc ${n}`])));
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'order', fullName: 'acme/order', clonePath: clone() })
      .returning();
    repoId = repo!.id;
    llm = new MockLLMProvider('openai', { structured: REVIEW_FIXTURE });
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git,
        llm: { openai: llm, openrouter: intentMock() },
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    if (work) await rm(work, { recursive: true, force: true });
  });

  async function createAgent(): Promise<{ id: string; version: number }> {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: uniq('Agent'), provider: 'openai', model: 'gpt-4.1', system_prompt: 'p' },
    });
    expect(res.statusCode).toBe(201);
    return res.json();
  }

  async function createSkill(name: string): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name, type: 'rubric', body: '# Rule' },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id;
  }

  async function link(agentId: string, skillIds: string[]) {
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: skillIds },
    });
    expect(res.statusCode).toBe(200);
  }

  const put = (kind: 'agents' | 'skills', id: string, paths: string[]) =>
    app.inject({
      method: 'PUT',
      url: `/repos/${repoId}/context/attachments/${kind}/${id}`,
      payload: { paths },
    });

  type Row = { paths: string[]; missing_paths: string[]; effective_chars: number };
  const attachments = async () =>
    (await app.inject({ method: 'GET', url: `/repos/${repoId}/context/attachments` })).json() as {
      agents: (Row & { agent_id: string })[];
      skills: (Row & { skill_id: string })[];
    };
  const agentRow = async (id: string) => (await attachments()).agents.find((r) => r.agent_id === id)!;

  async function review(agentId: string) {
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
    llm.calls.length = 0;
    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${pr!.id}/review`,
      payload: { agentId },
    });
    expect(res.statusCode).toBe(200);
    const runId: string = res.json().runs[0].run_id;
    await waitForPrRuns(pg.handle.db, pr!.id, { expected: 1 });
    let trace: RunTrace | undefined;
    for (let i = 0; i < 200 && !trace; i++) {
      const got = await app.inject({ method: 'GET', url: `/runs/${runId}/trace` });
      if (got.statusCode === 200) trace = got.json();
      else await new Promise((r) => setTimeout(r, 25));
    }
    const call = llm.calls.find((c) => c.method === 'completeStructured')!;
    const { messages } = call.req as StructuredRequest<unknown>;
    const user = messages.find((m) => m.role === 'user')!.content;
    return { trace: trace!, headings: user.match(/^### docs\/.*$/gm) ?? [] };
  }

  it('returns the saved order, also for missing documents (PC AC-39)', async () => {
    const agent = await createAgent();
    const skill = await createSkill(uniq('skill'));
    const first = ['docs/c.md', 'docs/a.md', 'docs/b.md'];
    const saved = await put('agents', agent.id, first);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().paths).toEqual(first);
    expect((await agentRow(agent.id)).paths).toEqual(first);
    const size = (await agentRow(agent.id)).effective_chars;

    const second = ['docs/b.md', 'docs/c.md', 'docs/a.md'];
    expect((await put('agents', agent.id, second)).json().paths).toEqual(second);
    expect(await agentRow(agent.id)).toMatchObject({ paths: second, effective_chars: size });
    const after = await app.inject({ method: 'GET', url: `/agents/${agent.id}` });
    expect(after.json().version).toBe(agent.version);

    const reversed = ['docs/z.md', 'docs/y.md'];
    expect((await put('skills', skill, reversed)).json().paths).toEqual(reversed);
    expect((await attachments()).skills.find((r) => r.skill_id === skill)!.paths).toEqual(reversed);

    await rm(join(clone(), 'docs/a.md'));
    await commit(clone(), {});
    expect(await agentRow(agent.id)).toMatchObject({
      paths: second,
      missing_paths: ['docs/a.md'],
    });
    await commit(clone(), { 'docs/a.md': 'Doc a' });
  });

  it('runs own documents first, then each skill in the agent order (PC AC-40)', async () => {
    const agent = await createAgent();
    const rubric = uniq('rubric');
    const style = uniq('style');
    const s1 = await createSkill(rubric);
    const s2 = await createSkill(style);
    await link(agent.id, [s1, s2]);
    // `docs/gone.md` cannot be saved through the API, so the own rows go in directly.
    await pg.handle.db.insert(t.agentContextDocs).values(
      ['docs/z.md', 'docs/gone.md', 'docs/a.md'].map((path, position) => ({
        workspaceId,
        repoId,
        agentId: agent.id,
        path,
        position,
      })),
    );
    expect((await put('skills', s1, ['docs/m.md', 'docs/a.md'])).statusCode).toBe(200);
    expect((await put('skills', s2, ['docs/b.md', 'docs/m.md'])).statusCode).toBe(200);

    const order = ['docs/z.md', 'docs/a.md', 'docs/m.md', 'docs/b.md'];
    const first = await review(agent.id);
    expect(first.headings).toEqual(order.map((p) => `### ${p}`));
    const context = first.trace.project_context!;
    expect(context.included.map((doc) => doc.path)).toEqual(order);
    expect(context.included[1]).toMatchObject({ via_agent: true, via_skills: [rubric] });
    expect(context.included[2]).toMatchObject({ via_skills: [rubric, style] });
    expect(context.skipped).toEqual([{ path: 'docs/gone.md', reason: 'missing' }]);
    expect(first.trace.specs_read).toEqual(order);

    await link(agent.id, [s2, s1]);
    const second = await review(agent.id);
    expect(second.trace.specs_read).toEqual(['docs/z.md', 'docs/a.md', 'docs/b.md', 'docs/m.md']);
  });

  it('keeps the saved order when a grown document is over budget (PC AC-46)', async () => {
    await commit(clone(), {
      'docs/mid.md': 'm'.repeat(20_000),
      'docs/big.md': 'g'.repeat(30_000),
      'docs/small.md': 's'.repeat(5_000),
    });
    const agent = await createAgent();
    const paths = ['docs/mid.md', 'docs/big.md', 'docs/small.md'];
    expect((await put('agents', agent.id, paths)).statusCode).toBe(200);
    await commit(clone(), { 'docs/big.md': 'g'.repeat(45_000) });

    const { trace } = await review(agent.id);
    expect(trace.specs_read).toEqual(['docs/mid.md', 'docs/small.md']);
    expect(trace.project_context!.skipped).toEqual([
      { path: 'docs/big.md', reason: 'over_budget' },
    ]);
  });
});

d('Migration 0015 (Testcontainers pg)', () => {
  const migrations = fileURLToPath(new URL('../src/db/migrations', import.meta.url));

  it('gives existing attachments path order and drops none (PC AC-45)', async () => {
    const container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    const url = container.getConnectionUri();
    const before = await mkdtemp(join(tmpdir(), 'dd-migrations-0014-'));
    const sql = postgres(url, { max: 1 });
    try {
      // The schema as of 0014: the same folder with a journal that stops there.
      await cp(migrations, before, { recursive: true });
      const journalPath = join(before, 'meta', '_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: { idx: number }[];
      };
      journal.entries = journal.entries.filter((e) => e.idx <= 14);
      await writeFile(journalPath, JSON.stringify(journal));
      await sql`CREATE EXTENSION IF NOT EXISTS vector`;
      await migrate(drizzle(sql), { migrationsFolder: before });

      const [ws] = await sql`INSERT INTO workspaces (name) VALUES ('w') RETURNING id`;
      const [repo] = await sql`INSERT INTO repos (workspace_id, owner, name, full_name)
        VALUES (${ws!.id}, 'o', 'n', 'o/n') RETURNING id`;
      const [agent] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
        VALUES (${ws!.id}, 'A', 'openai', 'gpt-4.1', 'p') RETURNING id`;
      const [skill] = await sql`INSERT INTO skills (workspace_id, name, description, type, source, body)
        VALUES (${ws!.id}, 'S', '', 'rubric', 'manual', 'b') RETURNING id`;
      for (const path of ['docs/b.md', 'docs/a.md']) {
        await sql`INSERT INTO agent_context_docs (workspace_id, repo_id, agent_id, path)
          VALUES (${ws!.id}, ${repo!.id}, ${agent!.id}, ${path})`;
      }
      for (const path of ['docs/d.md', 'docs/c.md']) {
        await sql`INSERT INTO skill_context_docs (workspace_id, repo_id, skill_id, path)
          VALUES (${ws!.id}, ${repo!.id}, ${skill!.id}, ${path})`;
      }

      await runMigrations(url);

      const handle = createDb(url, { max: 1 });
      try {
        const repository = new ProjectContextRepository(handle.db);
        const own = await repository.agentAttachments(ws!.id, repo!.id);
        expect(own.map((r) => [r.path, r.position])).toEqual([
          ['docs/a.md', 0],
          ['docs/b.md', 1],
        ]);
        const skillRows = await repository.skillAttachments(ws!.id, repo!.id);
        expect(skillRows.map((r) => [r.path, r.position])).toEqual([
          ['docs/c.md', 0],
          ['docs/d.md', 1],
        ]);
      } finally {
        await handle.close();
      }
    } finally {
      await sql.end({ timeout: 5 });
      await container.stop();
      await rm(before, { recursive: true, force: true });
    }
  });
});
