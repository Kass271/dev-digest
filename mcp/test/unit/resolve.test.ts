import { describe, expect, it } from 'vitest';
import { DevDigestApi } from '../../src/api/client.js';
import type { AgentDto } from '../../src/api/schemas.js';
import { Resolver, matchAgentFilter, resolveAgent } from '../../src/domain/resolve.js';
import { ToolError } from '../../src/errors.js';
import { fakeFetch, fixture, json } from '../helpers/fake-fetch.js';

const REPO_ID = '275c87a8-9d2c-4086-a73e-6fa5ea6a94ed';

function setup(routes: Parameters<typeof fakeFetch>[0] = {}) {
  let t = 1_000_000;
  const fake = fakeFetch({
    'GET /repos': () => json(fixture('repos')),
    [`GET /repos/${REPO_ID}/pulls`]: () => json(fixture('pulls')),
    ...routes,
  });
  const api = new DevDigestApi({ baseUrl: 'http://127.0.0.1:3001', fetch: fake.fetch });
  const resolver = new Resolver(api, { ttlMs: 600_000, now: () => t });
  return { ...fake, resolver, advance: (ms: number) => (t += ms) };
}

const count = (reqs: { path: string }[], path: string) => reqs.filter((r) => r.path === path).length;

async function toolError(p: Promise<unknown>): Promise<ToolError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ToolError) return e;
    throw e;
  }
  throw new Error('expected a ToolError');
}

describe('Resolver.resolveRepo', () => {
  it('matches full_name case-insensitively and caches the list', async () => {
    const { resolver, requests } = setup();
    expect((await resolver.resolveRepo('kass271/DEV-DIGEST')).id).toBe(REPO_ID);
    await resolver.resolveRepo('acme/payments-api');
    expect(count(requests, '/repos')).toBe(1);
  });

  it('re-lists once on an unknown name before failing, listing known repos', async () => {
    const { resolver, requests } = setup();
    await resolver.resolveRepo('acme/payments-api');
    const err = await toolError(resolver.resolveRepo('o/missing'));
    expect(err.code).toBe('repo_not_found');
    expect(err.message).toContain('acme/payments-api, Kass271/dev-digest');
    expect(count(requests, '/repos')).toBe(2);
  });

  it('expires the cache after the TTL', async () => {
    const { resolver, requests, advance } = setup();
    await resolver.resolveRepo('acme/payments-api');
    advance(600_001);
    await resolver.resolveRepo('acme/payments-api');
    expect(count(requests, '/repos')).toBe(2);
  });
});

describe('Resolver.resolvePr', () => {
  const path = `/repos/${REPO_ID}/pulls`;

  it('read path uses the cache within the TTL', async () => {
    const { resolver, requests } = setup();
    const repo = await resolver.resolveRepo('Kass271/dev-digest');
    expect((await resolver.resolvePr(repo, 3)).id).toBe('f1377fa4-0faf-470a-b1d4-973759e3c22d');
    await resolver.resolvePr(repo, 2);
    expect(count(requests, path)).toBe(1);
  });

  it('fresh (write path) always re-lists and refreshes the cache with the new head_sha', async () => {
    let head = 'f3b377ea00000000000000000000000000000000';
    const { resolver, requests } = setup({
      [`GET ${path}`]: () =>
        json((fixture('pulls') as { number: number; head_sha: string }[]).map((p) => (p.number === 3 ? { ...p, head_sha: head } : p))),
    });
    const repo = await resolver.resolveRepo('Kass271/dev-digest');
    expect((await resolver.resolvePr(repo, 3, { fresh: true })).head_sha).toBe(head);
    head = '1111111100000000000000000000000000000000';
    expect((await resolver.resolvePr(repo, 3, { fresh: true })).head_sha).toBe(head);
    expect(count(requests, path)).toBe(2);
    // A read right after sees the refreshed list without another request.
    expect((await resolver.resolvePr(repo, 3)).head_sha).toBe(head);
    expect(count(requests, path)).toBe(2);
  });

  it('a cache miss on the number re-lists before failing with known PRs', async () => {
    const { resolver, requests } = setup();
    const repo = await resolver.resolveRepo('Kass271/dev-digest');
    await resolver.resolvePr(repo, 3);
    const err = await toolError(resolver.resolvePr(repo, 99));
    expect(err.code).toBe('pr_not_found');
    expect(err.message).toContain('#3 feat: dev-workflow agents, PR Intent La…, #2 feat(skills)');
    expect(count(requests, path)).toBe(2);
  });

  it('404 on the PR list means the repo is gone → repo_not_found and caches dropped', async () => {
    const { resolver, requests } = setup({ [`GET ${path}`]: () => json({}, 404) });
    const repo = await resolver.resolveRepo('Kass271/dev-digest');
    expect((await toolError(resolver.resolvePr(repo, 3))).code).toBe('repo_not_found');
    await resolver.resolveRepo('Kass271/dev-digest');
    expect(count(requests, '/repos')).toBe(2);
  });
});

describe('resolveAgent', () => {
  const agents = fixture<AgentDto[]>('agents').map((a) => ({ ...a, description: a.description ?? null }));

  it('"all" → enabled agents only', () => {
    const t = resolveAgent(agents, 'ALL');
    expect(t.kind).toBe('all');
    expect(t.kind === 'all' && t.agents.map((a) => a.name)).toEqual(['General Reviewer', 'Security Reviewer']);
  });

  it('by id and by case-insensitive name', () => {
    expect(resolveAgent(agents, '17c8cf66-dfe5-4d6c-89af-c9c4c13c4d32')).toMatchObject({ kind: 'one', agent: { name: 'Security Reviewer' } });
    expect(resolveAgent(agents, ' general reviewer ')).toMatchObject({ kind: 'one', agent: { id: '9439360e-72e7-4982-8b6a-5a9ee6fdc0a3' } });
  });

  it('unknown → agent_not_found pointing to list_agents', () => {
    expect(() => resolveAgent(agents, 'Nope')).toThrow(/call list_agents/i);
  });

  it('ambiguous name → agent_not_found listing ids', () => {
    const dup = [...agents, { ...agents[0]!, id: 'dup-id', name: 'general REVIEWER' }];
    expect(() => resolveAgent(dup, 'General Reviewer')).toThrow(/matches 2 agents .*dup-id/);
  });

  it('disabled → agent_disabled; all with none enabled → agent_disabled', () => {
    expect(() => resolveAgent(agents, 'Docs Reviewer')).toThrow(/is disabled/);
    expect(() => resolveAgent(agents.map((a) => ({ ...a, enabled: false })), 'all')).toThrow(/No enabled agents/);
  });

  it('matchAgentFilter accepts disabled agents (read tools)', () => {
    expect(matchAgentFilter(agents, 'docs reviewer').name).toBe('Docs Reviewer');
    expect(() => matchAgentFilter(agents, 'x')).toThrow(/list_agents/);
  });
});
