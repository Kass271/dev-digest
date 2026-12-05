import { describe, it, expect } from 'vitest';
import type { PrIntentRecord } from '@devdigest/shared';
import { IntentService, IntentError, type IntentLog } from '../src/modules/intent/service.js';
import type {
  IntentStore,
  IntentUpsert,
  PullContext,
  StoredIntent,
} from '../src/modules/intent/repository.js';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { toRepoFile } from '../src/adapters/github/contents.js';
import { ConfigError, NotFoundError } from '../src/platform/errors.js';

class FakeStore implements IntentStore {
  stored: StoredIntent | null = null;
  upserts = 0;
  body: string | null;
  constructor(public ctx: PullContext | undefined) {
    this.body = ctx?.pull.body ?? null;
  }
  async get(_ws: string, _id: string) {
    if (!this.ctx) return undefined;
    return { headSha: this.ctx.pull.headSha, stored: this.stored };
  }
  async upsert(ws: string, prId: string, v: IntentUpsert) {
    if (ws !== 'ws') return; // mirrors the repository's workspace scoping
    this.upserts++;
    const { inputHash, headSha, tokensIn, tokensOut, costUsd, derivedAt, provider, model, ...fin } = v;
    this.stored = {
      inputHash,
      record: {
        pr_id: prId, ...fin, head_sha: headSha, provider, model,
        tokens_in: tokensIn, tokens_out: tokensOut, cost_usd: costUsd, derived_at: derivedAt.toISOString(),
      },
    };
  }
  async setHeadSha(_ws: string, _id: string, sha: string) {
    if (this.stored) this.stored.record = { ...this.stored.record, head_sha: sha };
  }
  async loadPullContext() {
    return this.ctx;
  }
  async setPullBody(_ws: string, _id: string, body: string | null) {
    this.body = body;
  }
}

const ctx = (over: Partial<PullContext['pull']> = {}): PullContext => ({
  pull: { id: 'pr1', number: 7, title: 'Add limiter', branch: 'feat/x', headSha: 'head1', body: null, ...over },
  repo: { owner: 'acme', name: 'app', fullName: 'acme/app' },
  commits: ['Add limiter'],
  files: [{ path: 'src/a.ts', additions: 1, deletions: 0 }],
});

const FIXTURE = {
  summary: 'Adds a rate limiter',
  type: 'feature',
  in_scope: ['limiter'],
  out_of_scope: [],
  acceptance: ['429 on abuse'],
  evidence: [{ claim: 'adds limiter', tier: 'direct', source_ref: 'pr-description' }],
};

function setup(opts: {
  ctx?: PullContext | undefined;
  detail?: ConstructorParameters<typeof MockGitHubClient>[0];
  llm?: MockLLMProvider;
  llmThrows?: Error;
  noGithub?: boolean;
} = {}) {
  const store = new FakeStore('ctx' in opts ? opts.ctx : ctx());
  const github = new MockGitHubClient(opts.detail ?? { detail: { body: 'Adds a rate limiter to the public API. Closes #3.', head_sha: 'head1' } });
  const llm = opts.llm ?? new MockLLMProvider('openrouter', { structured: FIXTURE });
  let choice = { provider: 'openrouter' as const, model: 'cheap-model' };
  const service = new IntentService({
    store,
    github: async () => {
      if (opts.noGithub) throw new ConfigError('no token');
      return github;
    },
    llm: async () => {
      if (opts.llmThrows) throw opts.llmThrows;
      return llm;
    },
    resolveModel: async () => choice,
    now: () => new Date('2026-12-04T10:00:00Z'),
  });
  return { service, store, github, llm, setChoice: (c: typeof choice) => (choice = c) };
}
const llmCalls = (llm: MockLLMProvider) => llm.calls.filter((c) => c.method === 'completeStructured').length;

class Log implements IntentLog {
  lines: { kind: string; msg: string; data?: unknown }[] = [];
  async step<T>(label: string, fn: () => Promise<T>) {
    this.lines.push({ kind: 'step', msg: label });
    return fn();
  }
  info(msg: string, data?: unknown) { this.lines.push({ kind: 'info', msg, data }); }
  result(msg: string, data?: unknown) { this.lines.push({ kind: 'result', msg, data }); }
}

describe('IntentService.derive', () => {
  it('cache hit makes no LLM call; force makes exactly one', async () => {
    const s = setup();
    const a = await s.service.derive('ws', 'pr1');
    expect(a.cached).toBe(false);
    expect(llmCalls(s.llm)).toBe(1);
    const b = await s.service.derive('ws', 'pr1');
    expect(b.cached).toBe(true);
    expect(llmCalls(s.llm)).toBe(1);
    expect(b.record).toEqual(a.record);
    const c = await s.service.derive('ws', 'pr1', { force: true });
    expect(c.cached).toBe(false);
    expect(llmCalls(s.llm)).toBe(2);
  });

  it('a changed Settings model invalidates the cache and the request uses that model', async () => {
    const s = setup();
    await s.service.derive('ws', 'pr1');
    s.setChoice({ provider: 'openrouter', model: 'other-model' });
    const r = await s.service.derive('ws', 'pr1');
    expect(r.cached).toBe(false);
    expect((s.llm.calls.at(-1)!.req as { model: string }).model).toBe('other-model');
  });

  it('persists the GitHub body when the DB body is null (AC11) and returns it', async () => {
    const s = setup();
    const r = await s.service.derive('ws', 'pr1');
    expect(s.store.body).toBe('Adds a rate limiter to the public API. Closes #3.');
    expect(r.prBody).toBe(s.store.body);
  });

  it('never fetches external URLs; records them (without query) as unresolved', async () => {
    const body = 'Spec https://corp.atlassian.net/browse/ABC-1?token=s and ABC-2. See docs/plan.md';
    const s = setup({ detail: { detail: { body, head_sha: 'head1' }, files: { 'docs/plan.md': '# Plan' } } });
    const r = await s.service.derive('ws', 'pr1');
    expect(s.github.fileRequests).toEqual([{ path: 'docs/plan.md', ref: 'head1' }]);
    expect(s.github.issueRequests).toEqual([]);
    const refs = r.record.unresolved_refs;
    expect(refs.some((u) => u.kind === 'external_url' && u.ref === 'https://corp.atlassian.net/browse/ABC-1')).toBe(true);
    expect(refs.some((u) => u.kind === 'ticket_key' && u.ref === 'ABC-2')).toBe(true);
    expect(JSON.stringify(refs)).not.toContain('token');
    expect(r.record.sources.some((x) => x.id === 'doc:docs/plan.md')).toBe(true);
  });

  it('records unfetchable docs and issues as unresolved', async () => {
    const s = setup({
      detail: { detail: { body: 'See docs/missing.md and #9', head_sha: 'head1' }, issues: { 9: new Error('404') } },
    });
    const r = await s.service.derive('ws', 'pr1');
    const kinds = r.record.unresolved_refs.map((u) => u.kind).sort();
    expect(kinds).toEqual(['doc_unavailable', 'issue_unavailable']);
  });

  it('an oversize doc coming through the real toRepoFile path is classified doc_too_large by the service', async () => {
    const s = setup({ detail: { detail: { body: 'See docs/big.md', head_sha: 'head1' } } });
    // Raw GitHub payload: a real 150 KB text file; the adapter returns it whole (below its
    // 1 MB cap) and only the service's MAX_DOC_RAW_BYTES decides it is too large.
    const text = Buffer.from('a'.repeat(150_000));
    const raw = { type: 'file', path: 'docs/big.md', sha: 'x', size: text.length, encoding: 'base64', content: text.toString('base64') };
    s.github.getFileContent = async () => toRepoFile(raw);
    const r = await s.service.derive('ws', 'pr1');
    expect(r.record.unresolved_refs).toContainEqual({ kind: 'doc_too_large', ref: 'docs/big.md' });
    expect(r.record.sources.some((x) => x.kind === 'doc')).toBe(false);
  });

  it('upsert is scoped to the workspace (a foreign workspace writes nothing)', async () => {
    const s = setup();
    await s.store.upsert('other-ws', 'pr1', {} as IntentUpsert);
    expect(s.store.upserts).toBe(0);
  });

  it('forReview returns a ready promptIntent (null when nothing was derived)', async () => {
    const ok = await setup().service.forReview('ws', 'pr1', undefined, new Log());
    expect(ok.promptIntent).toMatchObject({ summary: 'Adds a rate limiter' });
    const none = await setup({ ctx: undefined }).service.forReview('ws', 'x', undefined, new Log());
    expect(none.promptIntent).toBeNull();
  });

  it('falls back to persisted rows without a GitHub token and skips issues/docs', async () => {
    const s = setup({ ctx: ctx({ body: 'Plan in docs/plan.md, fixes #4' }), noGithub: true });
    const r = await s.service.derive('ws', 'pr1');
    expect(r.record.sources.some((x) => x.kind === 'doc' || x.kind === 'issue')).toBe(false);
    expect(r.record.unresolved_refs.map((u) => u.kind).sort()).toEqual(['doc_unavailable', 'issue_unavailable']);
    expect(s.github.fileRequests).toEqual([]);
  });

  it('LLM failure rejects derive with a reason; no key stays a ConfigError', async () => {
    const llm = new MockLLMProvider('openrouter');
    llm.completeStructured = (async () => { throw new Error('upstream 500'); }) as typeof llm.completeStructured;
    const s = setup({ llm });
    await expect(s.service.derive('ws', 'pr1')).rejects.toBeInstanceOf(IntentError);
    const k = setup({ llmThrows: new ConfigError('OPENROUTER_API_KEY is not configured') });
    await expect(k.service.derive('ws', 'pr1')).rejects.toBeInstanceOf(ConfigError);
  });

  it('unknown PR → NotFoundError', async () => {
    const s = setup({ ctx: undefined });
    await expect(s.service.derive('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(s.service.getForPull('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('IntentService.getForPull / forReview', () => {
  it('getForPull reports stale when the head moved', async () => {
    const s = setup();
    await s.service.derive('ws', 'pr1');
    expect((await s.service.getForPull('ws', 'pr1')).stale).toBe(false);
    s.store.ctx!.pull.headSha = 'head2';
    const r = await s.service.getForPull('ws', 'pr1');
    expect(r.intent).not.toBeNull();
    expect(r.stale).toBe(true);
  });

  it('forReview logs ids/counts only and returns a derived snapshot', async () => {
    const s = setup();
    const log = new Log();
    const r = await s.service.forReview('ws', 'pr1', undefined, log);
    expect(r.snapshot.status).toBe('derived');
    expect(r.record).not.toBeNull();
    const ready = log.lines.find((l) => l.kind === 'result')!;
    expect(ready.msg).toMatch(/^PR intent: feature, confidence \w+ \(\d\.\d\d\), derived via openrouter\/cheap-model/);
    const data = ready.data as Record<string, unknown>;
    expect(data.event).toBe('intent.ready');
    expect(data.cache).toBe('miss');
    const dump = JSON.stringify(log.lines);
    expect(dump).not.toContain('Adds a rate limiter');
    expect((await s.service.forReview('ws', 'pr1', undefined, new Log())).snapshot.status).toBe('cached');
  });

  it('deriveForPull logs ids/counts/model/cost only and returns the route response', async () => {
    const s = setup();
    const lines: { obj: Record<string, unknown>; msg: string }[] = [];
    const log = { info: (obj: Record<string, unknown>, msg: string) => lines.push({ obj, msg }) };
    const first = await s.service.deriveForPull('ws', 'pr1', false, log);
    expect(first).toMatchObject({ stale: false, cached: false });
    expect(first.intent?.intent).toBe('Adds a rate limiter');
    const second = await s.service.deriveForPull('ws', 'pr1', false, log);
    expect(second.cached).toBe(true);
    // the miss also logs the content-free prompt record before the LLM call
    expect(lines.map((l) => l.msg)).toEqual(['prompt assembled', 'intent: derived', 'intent: derived']);
    lines.shift();
    expect(Object.keys(lines[0]!.obj).sort()).toEqual(
      ['cache', 'confidenceLevel', 'costUsd', 'latencyMs', 'model', 'prId', 'provider', 'sources', 'unresolved'],
    );
    expect(lines.map((l) => l.obj.cache)).toEqual(['miss', 'hit']);
    expect(JSON.stringify(lines)).not.toContain('Adds a rate limiter');
  });

  it('forReview never throws: LLM error → failed, no key → skipped', async () => {
    const llm = new MockLLMProvider('openrouter');
    llm.completeStructured = (async () => { throw new Error('boom secret body'); }) as typeof llm.completeStructured;
    const log = new Log();
    const r = await setup({ llm }).service.forReview('ws', 'pr1', undefined, log);
    expect(r.snapshot).toEqual({ status: 'failed', reason: 'llm_error' });
    expect(r.record).toBeNull();
    expect(log.lines.at(-1)).toMatchObject({ kind: 'info', data: { event: 'intent.failed', reason: 'llm_error' } });
    expect(log.lines.at(-1)!.msg).not.toContain('secret');
    const k = await setup({ llmThrows: new ConfigError('x') }).service.forReview('ws', 'pr1', undefined, new Log());
    expect(k.snapshot).toEqual({ status: 'skipped', reason: 'no_key' });
  });

  it('forReview of an unknown PR also does not throw', async () => {
    const r = await setup({ ctx: undefined }).service.forReview('ws', 'x', undefined, new Log());
    expect(r.record).toBeNull();
  });
});
