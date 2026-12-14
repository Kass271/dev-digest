import { describe, expect, it } from 'vitest';
import type {
  BlastResponse,
  StructuredRequest,
  StructuredResult,
  IssueMeta,
  PrBrief,
} from '@devdigest/shared';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { BriefService, type BriefDeps, type BriefLog } from '../src/modules/brief/service.js';
import { ConfigError } from '../src/platform/errors.js';

const PR_ID = 'pr-1';
const SUMMARY = 'Adds a Redis rate limiter.';
const DESCRIPTION = 'Add rate limiting to the public API.';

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

const FILES = [
  {
    path: 'src/config.ts',
    additions: 4,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  HUNK_BODY_7f3: 1,\n   redisUrl: x,',
  },
  {
    path: 'src/middleware/ratelimit.ts',
    additions: 80,
    deletions: 4,
    patch: '@@ -1,4 +1,40 @@\n+HUNK_BODY_7f3',
  },
];

/** Counts structured calls; can fail, or hold its answer until released. */
class Stub extends MockLLMProvider {
  requests: StructuredRequest<unknown>[] = [];
  failure: Error | null = null;
  hold: Promise<void> | null = null;

  constructor(answer: unknown = ANSWER) {
    super('openai', { structured: answer });
  }

  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.requests.push(req as StructuredRequest<unknown>);
    await this.hold;
    if (this.failure) throw this.failure;
    return super.completeStructured(req);
  }

  /** System + user text of the first request. */
  get sent(): { system: string; user: string } {
    const [system, user] = this.requests[0]!.messages;
    return { system: system!.content as string, user: user!.content as string };
  }
}

function setup(o: { llm?: Stub; deps?: Partial<BriefDeps>; body?: string; headSha?: string } = {}) {
  const llm = o.llm ?? new Stub();
  const stored = new Map<string, unknown>();
  const records: { level: 'info' | 'warn'; obj: Record<string, unknown>; msg: string }[] = [];
  const clock = { ms: Date.parse('2026-12-14T10:00:00Z') };
  const pr = {
    repoId: 'repo-1',
    number: 482,
    title: 'Add rate limiting',
    body: o.body ?? DESCRIPTION,
    headSha: o.headSha ?? 'abc123',
    additions: 84,
    deletions: 4,
    filesCount: 2,
  };
  const service = new BriefService({
    store: {
      get: async (_ws, id) => (stored.has(id) ? { json: stored.get(id) } : null),
      upsert: async (_ws, id, json) => (stored.set(id, json), true),
    },
    pulls: { getPull: async () => pr, getPrFiles: async () => FILES },
    repo: async () => ({ id: 'repo-1', owner: 'acme', name: 'api', clonePath: '/clone' }),
    intent: async () => ({ intent: 'Limit requests', in_scope: ['api'], out_of_scope: [] }),
    blast: async () => BLAST,
    smartDiff: async () => ({
      groups: [
        {
          role: 'core',
          files: [
            { path: 'src/middleware/ratelimit.ts', additions: 80, deletions: 4, finding_lines: [] },
          ],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 88, proposed_splits: [] },
    }),
    github: async () => ({
      getIssue: async (_repo: unknown, n: number): Promise<IssueMeta> => ({
        number: n,
        title: 'Login fails',
        body: 'steps',
        state: 'open',
      }),
    }),
    docs: async () => ({ commitSha: 'c0ffee', docs: [], skipped: [] }),
    resolveModel: async () => ({ provider: 'openai', model: 'gpt-4.1' }),
    llm: async () => llm,
    countTokens: (text) => Math.ceil(text.length / 4),
    now: () => new Date(clock.ms),
    ...o.deps,
  });
  const log: BriefLog = {
    info: (obj, msg) => records.push({ level: 'info', obj, msg }),
    warn: (obj, msg) => records.push({ level: 'warn', obj, msg }),
  };
  return {
    service,
    llm,
    stored,
    records,
    clock,
    pr,
    generate: () => service.generate('ws', PR_ID, log),
    get: () => service.get('ws', PR_ID),
    outcome: () => records.filter((r) => 'outcome' in r.obj),
  };
}

const OUTCOME_KEYS = [
  'prId',
  'provider',
  'model',
  'attempts',
  'inputTokens',
  'sectionTokens',
  'tokensIn',
  'tokensOut',
  'costUsd',
  'latencyMs',
  'missingInputs',
  'filesListed',
  'specsSent',
  'specsSkipped',
  'droppedRisks',
  'droppedFocus',
  'droppedFileRefs',
  'outcome',
];

describe('BriefService.generate', () => {
  it('sends one request without hunk bodies and stores the brief (AC-1, AC-2)', async () => {
    const t = setup();
    const res = await t.generate();
    expect(res).toMatchObject({ stale: false, generating: false });
    expect(res.brief).toMatchObject({
      summary: SUMMARY,
      review_focus: ANSWER.review_focus,
      head_sha: 'abc123',
      provider: 'openai',
      model: 'gpt-4.1',
      history: { history: [] },
    });
    expect(res.brief!.risks.risks).toHaveLength(1);
    expect(t.llm.requests).toHaveLength(1);
    expect(t.llm.requests[0]).toMatchObject({
      maxRetries: 0,
      maxTokens: 3000,
      reasoning: 'off',
      model: 'gpt-4.1',
      schemaName: 'pr_brief',
    });
    const all = t.llm.sent.system + t.llm.sent.user;
    expect(all).toContain('src/config.ts');
    expect(all).toContain('+4');
    expect(all).not.toContain('HUNK_BODY_7f3');
    expect(t.stored.get(PR_ID)).toEqual(res.brief);
    expect((await t.get()).brief).toEqual(res.brief);
    t.pr.headSha = 'def456';
    expect((await t.get()).stale).toBe(true);
    expect(t.llm.requests).toHaveLength(1);
  });

  it('drops a blast-only item when blast is off, keeps a partial index (AC-4)', async () => {
    const answer = { ...ANSWER, review_focus: [{ file: 'src/server.ts', line: 88, reason: 'r' }] };
    const off = setup({
      llm: new Stub(answer),
      deps: { blast: async () => ({ ...BLAST, degraded: true, reason: 'flag_off' }) },
    });
    const a = await off.generate();
    expect(a.brief!.missing_inputs).toContain('blast');
    expect(a.brief!.blast).toBeNull();
    expect(a.brief!.review_focus).toEqual([]);
    expect(off.llm.sent.system).toMatch(/Missing facts[^\n]*blast/);

    const partial = setup({
      llm: new Stub(answer),
      deps: { blast: async () => ({ ...BLAST, degraded: true, reason: 'index_partial' }) },
    });
    const b = await partial.generate();
    expect(b.brief!.missing_inputs).not.toContain('blast');
    expect(b.brief!.review_focus).toEqual(answer.review_focus);
    expect(partial.llm.sent.user).toContain('index_partial');

    const thrown = setup({ deps: { blast: () => Promise.reject(new Error('index gone')) } });
    expect((await thrown.generate()).brief!.missing_inputs).toContain('blast');
  });

  it('warns without content when blast or smart diff fails', async () => {
    const t = setup({
      deps: {
        blast: () => Promise.reject(new Error('SECRET_blast_detail')),
        smartDiff: () => Promise.reject(new Error('SECRET_diff_detail')),
      },
    });
    await t.generate();
    const warns = t.records.filter((r) => r.level === 'warn');
    expect(warns).toEqual([
      { level: 'warn', obj: { prId: PR_ID }, msg: 'blast radius could not be computed' },
      { level: 'warn', obj: { prId: PR_ID }, msg: 'smart diff could not be computed' },
    ]);
    expect(JSON.stringify(t.records)).not.toContain('SECRET_');
  });

  it('refuses a concurrent generation and drops a result that outlived its slot (AC-10)', async () => {
    const t = setup();
    let release!: () => void;
    t.llm.hold = new Promise<void>((resolve) => (release = resolve));
    const running = t.generate();
    const settled = running.catch((err: unknown) => err);
    await expect.poll(() => t.llm.requests.length).toBe(1);

    await expect(t.generate()).rejects.toMatchObject({
      code: 'brief_in_progress',
      statusCode: 409,
    });
    expect(t.llm.requests).toHaveLength(1);
    expect((await t.get()).generating).toBe(true);
    t.clock.ms += 150_001;
    expect((await t.get()).generating).toBe(false);

    release();
    expect(await settled).toMatchObject({ code: 'brief_generation_failed' });
    expect(t.stored.size).toBe(0);
  });

  it('releases the slot after success', async () => {
    const t = setup();
    await t.generate();
    expect((await t.get()).generating).toBe(false);
    await t.generate();
    expect(t.llm.requests).toHaveLength(2);
  });

  it('409 brief_no_files without a request (AC-12)', async () => {
    const t = setup({
      deps: { pulls: { getPull: async () => setup().pr, getPrFiles: async () => [] } },
    });
    await expect(t.generate()).rejects.toMatchObject({ code: 'brief_no_files', statusCode: 409 });
    expect(t.llm.requests).toHaveLength(0);
    expect((await t.get()).generating).toBe(false);
  });

  it('404 for an unknown PR before any read', async () => {
    const t = setup({
      deps: { pulls: { getPull: async () => undefined, getPrFiles: async () => FILES } },
    });
    await expect(t.generate()).rejects.toMatchObject({ statusCode: 404 });
    await expect(t.get()).rejects.toMatchObject({ statusCode: 404 });
    expect(t.llm.requests).toHaveLength(0);
  });

  it('500 config_error before any request when the key is missing (AC-13)', async () => {
    const t = setup({
      deps: { llm: () => Promise.reject(new ConfigError('OPENAI_API_KEY is not configured')) },
    });
    await expect(t.generate()).rejects.toMatchObject({ code: 'config_error', statusCode: 500 });
    expect(t.llm.requests).toHaveLength(0);
    expect(t.outcome()[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'config_error' });
  });

  it('writes one prompt record and one content-free outcome line (AC-14)', async () => {
    const t = setup();
    await t.generate();
    const prompts = t.records.filter((r) => r.obj.event === 'prompt.assembled');
    expect(prompts).toHaveLength(1);
    expect(prompts[0]!.obj.feature).toBe('risk_brief');
    expect(t.outcome()).toHaveLength(1);
    const { obj } = t.outcome()[0]!;
    expect(Object.keys(obj).sort()).toEqual([...OUTCOME_KEYS].sort());
    expect(obj).toMatchObject({ prId: PR_ID, attempts: 1, outcome: 'ok' });
    const logged = JSON.stringify(t.records);
    expect(logged).not.toContain(SUMMARY);
    expect(logged).not.toContain(DESCRIPTION);
  });

  it('passes the linked issue, or reports it missing (AC-15)', async () => {
    const ok = setup({ body: 'Fixes #12' });
    const a = await ok.generate();
    expect(ok.llm.sent.user).toContain('Login fails');
    expect(a.brief!.inputs.linked_issue).toBe(12);
    expect(a.brief!.missing_inputs).not.toContain('linked_issue');

    const down = setup({
      body: 'Fixes #12',
      deps: { github: () => Promise.reject(new Error('no token')) },
    });
    const b = await down.generate();
    expect(b.brief!.missing_inputs).toContain('linked_issue');
    expect(b.brief!.inputs.linked_issue).toBe(12);
  });

  it('stores how many items grounding dropped (AC-3)', async () => {
    const [risk] = ANSWER.risks;
    const t = setup({
      llm: new Stub({
        ...ANSWER,
        risks: [
          { ...risk, file_refs: ['./src/middleware/ratelimit.ts:12-18', 'src/ghost.ts'] },
          { ...risk, file_refs: ['lib/none.ts'] },
        ],
        review_focus: [
          { file: 'src/ghost.ts', line: 3, reason: 'a' },
          { file: 'src/server.ts', line: 88, reason: 'b' },
          { file: 'b/src/config.ts', line: 12, reason: 'c' },
        ],
      }),
    });
    await t.generate();
    expect(t.stored.get(PR_ID)).toMatchObject({
      risks: { risks: [{ file_refs: ['src/middleware/ratelimit.ts:12-18'] }] },
      review_focus: [
        { file: 'src/server.ts', line: 88 },
        { file: 'src/config.ts', line: 12 },
      ],
      inputs: { dropped: { risks: 1, review_focus: 1, file_refs: 2 } },
    });
  });

  it('stores the file counts and the input size of a largest PR (AC-6)', async () => {
    const files = Array.from({ length: 100 }, (_, i) => ({
      path: `src/module-${i}/file.ts`,
      additions: 10,
      deletions: 1,
      patch: '@@ -1,3 +1,12 @@\n+x',
    }));
    const docs = Array.from({ length: 10 }, (_, i) => ({
      path: `docs/${i}.md`,
      text: 'word '.repeat(6_000),
    }));
    const t = setup({
      deps: {
        pulls: {
          getPull: async () => ({
            ...setup().pr,
            body: `Fixes #12 ${'word '.repeat(12_000)}`,
            filesCount: 140,
          }),
          getPrFiles: async () => files,
        },
        github: async () => ({
          getIssue: async (): Promise<IssueMeta> => ({
            number: 12,
            title: 'Login fails',
            body: 'word '.repeat(4_000),
            state: 'open',
          }),
        }),
        docs: async () => ({ commitSha: 'c0ffee', docs, skipped: [] }),
      },
    });
    await t.generate();
    const { inputs } = t.stored.get(PR_ID) as PrBrief;
    expect(inputs.files_total).toBe(140);
    expect(inputs.files_stored).toBe(100);
    expect(inputs.input_tokens).toBeLessThanOrEqual(8000);
  });

  it('gives up on a slow issue fetch and reports it missing', async () => {
    const t = setup({
      body: 'Fixes #12',
      deps: {
        issueTimeoutMs: 20,
        github: async () => ({ getIssue: () => new Promise<IssueMeta>(() => {}) }),
      },
    });
    const { brief } = await t.generate();
    expect(brief!.missing_inputs).toContain('linked_issue');
    expect(brief!.inputs.linked_issue).toBe(12);
    expect(t.llm.requests).toHaveLength(1);
  });

  it('snaps focus lines to lines the facts know (AC-16)', async () => {
    const focus = [
      { file: 'src/config.ts', line: 400, reason: 'a' },
      { file: 'src/config.ts', line: 12, reason: 'b' },
      { file: 'src/server.ts', line: 5, reason: 'c' },
    ];
    const t = setup({ llm: new Stub({ ...ANSWER, review_focus: focus }) });
    expect((await t.generate()).brief!.review_focus.map((f) => f.line)).toEqual([10, 12, 88]);

    const noPatch = setup({
      llm: new Stub({ ...ANSWER, review_focus: [focus[0]] }),
      deps: {
        pulls: {
          getPull: async () => setup().pr,
          getPrFiles: async () => FILES.map((f) => ({ ...f, patch: null })),
        },
      },
    });
    expect((await noPatch.generate()).brief!.review_focus[0]!.line).toBe(400);
  });

  it('caps the lists and the summary in the model order (AC-17)', async () => {
    const t = setup({
      llm: new Stub({
        summary: 's'.repeat(900),
        risks: Array.from({ length: 12 }, (_, i) => ({ ...ANSWER.risks[0], title: `r${i}` })),
        review_focus: Array.from({ length: 10 }, (_, i) => ({
          file: 'src/config.ts',
          line: 12,
          reason: `f${i}`,
        })),
      }),
    });
    const { brief } = await t.generate();
    expect(brief!.risks.risks.map((r) => r.title)).toEqual(
      Array.from({ length: 8 }, (_, i) => `r${i}`),
    );
    expect(brief!.review_focus).toHaveLength(8);
    expect(brief!.summary.length).toBeLessThanOrEqual(600);
    expect(brief!.summary.endsWith('…')).toBe(true);
  });

  it('keeps the previous brief on a timeout, an error or an empty summary (AC-20)', async () => {
    const t = setup({ deps: { llmTimeoutMs: 50 } });
    await t.generate();
    const before = t.stored.get(PR_ID);

    t.llm.hold = new Promise<void>(() => {});
    await expect(t.generate()).rejects.toMatchObject({
      code: 'brief_generation_failed',
      statusCode: 502,
      message: "Couldn't generate the brief.",
    });
    expect(t.outcome().at(-1)!.obj).toMatchObject({ outcome: 'failed', reason: 'timeout' });

    t.llm.hold = null;
    t.llm.failure = new Error('upstream said no: sk-secret');
    await expect(t.generate()).rejects.toMatchObject({ code: 'brief_generation_failed' });
    expect(t.outcome().at(-1)!.obj).toMatchObject({ reason: 'llm_error' });

    const blank = setup({ llm: new Stub({ ...ANSWER, summary: '  ' }) });
    await expect(blank.generate()).rejects.toMatchObject({ code: 'brief_generation_failed' });
    expect(blank.outcome()[0]!.obj).toMatchObject({ reason: 'invalid_output' });
    expect(t.stored.get(PR_ID)).toEqual(before);
  });

  it('keeps the document order and lists unreadable documents last as skipped', async () => {
    const t = setup({
      deps: {
        docs: async () => ({
          commitSha: 'c0ffee',
          docs: ['docs/b.md', 'Specs/a.md', 'docs/c.md'].map((path) => ({ path, text: path })),
          skipped: [{ path: 'docs/gone.md', reason: 'missing' }],
        }),
      },
    });
    const { brief } = await t.generate();
    expect(brief!.inputs.specs.map((s) => [s.path, s.status])).toEqual([
      ['docs/b.md', 'sent'],
      ['Specs/a.md', 'sent'],
      ['docs/c.md', 'sent'],
      ['docs/gone.md', 'skipped'],
    ]);
    const at = ['docs/b.md', 'Specs/a.md', 'docs/c.md'].map((p) =>
      t.llm.sent.user.indexOf(`Path: ${p}`),
    );
    expect(at).toEqual([...at].sort((x, y) => x - y));
    expect(t.outcome()[0]!.obj).toMatchObject({ specsSent: 3, specsSkipped: 1 });
  });
});
