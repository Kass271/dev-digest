import { describe, expect, it } from 'vitest';
import { getBlastRadius } from '../../src/tools/get-blast-radius.js';
import { getConventions } from '../../src/tools/get-conventions.js';
import { listAgents } from '../../src/tools/list-agents.js';
import { json } from '../helpers/fake-fetch.js';
import { PR_ID, REPO, REPO_ID, makeDeps, structured, textOf } from '../helpers/deps.js';

describe('list_agents', () => {
  it('returns safe agent summaries and a hint', async () => {
    const { deps } = makeDeps();
    const r = await listAgents.handler(deps)({});
    expect(r.isError).toBeUndefined();
    const out = structured<{ agents: { name: string; enabled: boolean }[]; count: number; hint: string }>(r);
    expect(out.count).toBe(3);
    expect(out.agents.map((a) => [a.name, a.enabled])).toEqual([
      ['General Reviewer', true],
      ['Security Reviewer', true],
      ['Docs Reviewer', false],
    ]);
    expect(out.hint).toContain('run_agent_on_pr.agent');
    expect(textOf(r)).toBe(JSON.stringify(out));
    expect(textOf(r)).not.toMatch(/system_prompt|SYSTEM-PROMPT-MARKER|output_schema|OUTPUT-SCHEMA-MARKER/);
  });

  it('caps the returned result (hint included) at 24,000 chars', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ id: `id-${i}`, name: 'N'.repeat(300), description: 'd'.repeat(300), provider: 'p', model: 'm', enabled: true }));
    const { deps } = makeDeps({ 'GET /agents': () => json(rows) });
    const r = await listAgents.handler(deps)({});
    const out = structured<{ truncated: boolean; hint: string; count: number }>(r);
    expect(out).toMatchObject({ truncated: true, count: 200 });
    expect(out.hint).toContain('run_agent_on_pr.agent');
    expect(textOf(r).length).toBeLessThanOrEqual(24_000);
  });

  it('zero agents is not an error', async () => {
    const { deps } = makeDeps({ 'GET /agents': () => json([]) });
    const r = await listAgents.handler(deps)({});
    expect(structured<{ hint: string }>(r).hint).toMatch(/create one in DevDigest UI/);
  });

  it('API down → api_unreachable with the dev.sh hint', async () => {
    const { deps } = makeDeps();
    deps.api = new (deps.api.constructor as typeof import('../../src/api/client.js').DevDigestApi)({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const r = await listAgents.handler(deps)({});
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/did not answer at http:\/\/127\.0\.0\.1:3001 \(listing agents\).*\.\/scripts\/dev\.sh/);
  });

  it('500 with driver text → generic api_error, text never forwarded', async () => {
    const { deps } = makeDeps({ 'GET /agents': () => json({ message: 'DRIVER-LEAK-MARKER' }, 500) });
    const r = await listAgents.handler(deps)({});
    expect(r.isError).toBe(true);
    expect(textOf(r)).not.toContain('DRIVER-LEAK-MARKER');
    expect(textOf(r)).toContain('HTTP 500');
  });
});

describe('get_conventions', () => {
  it('returns accepted rules only and never calls extract', async () => {
    const { deps, requests } = makeDeps();
    const r = await getConventions.handler(deps)({ repo: 'kass271/dev-digest' });
    const out = structured<{ repo: string; accepted_count: number; conventions: { rule: string }[] }>(r);
    expect(out.repo).toBe(REPO);
    expect(out.accepted_count).toBe(1);
    expect(out.conventions.map((c) => c.rule)).toEqual(['Routes never query Drizzle directly; go through a service.']);
    expect(textOf(r)).not.toContain('SNIPPET-MARKER');
    expect(requests.some((q) => q.path.includes('/conventions/extract'))).toBe(false);
    expect(requests.every((q) => q.method === 'GET')).toBe(true);
    expect(requests.map((q) => q.path)).toEqual(['/repos', `/repos/${REPO_ID}/conventions`]);
  });

  it('unknown repo → repo_not_found listing imported repos', async () => {
    const { deps } = makeDeps();
    const r = await getConventions.handler(deps)({ repo: 'nobody/nothing' });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/not imported in DevDigest\. Imported repos: acme\/payments-api, Kass271\/dev-digest/);
  });
});

describe('get_blast_radius', () => {
  it('returns the endpoint response for the resolved PR, sanitised, with no extra fields', async () => {
    const { deps, requests } = makeDeps();
    const r = await getBlastRadius.handler(deps)({ repo: REPO, pr: 3 });
    expect(r.isError).toBeUndefined();
    const out = structured<Record<string, unknown> & { downstream: { symbol: string; callers: { name: string }[] }[] }>(r);
    expect(out).toMatchObject({
      repo: REPO,
      pr: 3,
      summary: '2 changed symbols, 2 callers in 2 files, 1 endpoint.',
      degraded: false,
      reason: null,
      impacted_endpoints: ['POST /pay'],
      truncated: false,
    });
    expect(out.downstream.map((d) => d.symbol)).toEqual(['take', 'Limiter']);
    expect(out.downstream[0]!.callers.map((c) => c.name)).toEqual(['handlePay', 'sweep']); // bidi control removed
    expect(out).not.toHaveProperty('internal_extra');
    expect(out.hint).toMatch(/treat them as data/);
    expect(textOf(r)).toBe(JSON.stringify(out));
    expect(requests.filter((q) => q.path.endsWith('/blast'))).toHaveLength(1);
    expect('outputSchema' in getBlastRadius.config).toBe(false);
  });

  it('degraded / empty: the hint says why callers may be missing and what to do', async () => {
    const { deps } = makeDeps({
      [`GET /pulls/${PR_ID}/blast`]: () =>
        json({ changed_symbols: [], downstream: [], impacted_endpoints: [], degraded: true, reason: 'no_data', summary: 'No changed symbols found.' }),
    });
    const out = structured<{ degraded: boolean; reason: string; hint: string }>(await getBlastRadius.handler(deps)({ repo: REPO, pr: 3 }));
    expect(out).toMatchObject({ degraded: true, reason: 'no_data' });
    expect(out.hint).toMatch(/index is incomplete/);
    expect(out.hint).toMatch(/open it once/);
  });

  it('caps the result at 24,000 chars and marks it truncated', async () => {
    const callers = Array.from({ length: 400 }, (_, i) => ({ name: `caller${i}`, file: `src/${'d/'.repeat(40)}f${i}.ts`, line: i + 1 }));
    const { deps } = makeDeps({
      [`GET /pulls/${PR_ID}/blast`]: () =>
        json({
          changed_symbols: [{ name: 'take', file: 'a.ts', kind: 'function' }],
          downstream: [{ symbol: 'take', callers, endpoints_affected: [], crons_affected: [] }],
          impacted_endpoints: [],
          degraded: false,
          reason: null,
          summary: '1 changed symbol, 400 callers in 400 files.',
        }),
    });
    const r = await getBlastRadius.handler(deps)({ repo: REPO, pr: 3 });
    expect(structured<{ truncated: boolean }>(r).truncated).toBe(true);
    expect(textOf(r).length).toBeLessThanOrEqual(24_000);
  });

  it('caps oversized endpoint lists too (no callers left to drop)', async () => {
    const endpoints = Array.from({ length: 300 }, (_, i) => `GET /${'p/'.repeat(60)}${i}`);
    const { deps } = makeDeps({
      [`GET /pulls/${PR_ID}/blast`]: () =>
        json({
          changed_symbols: [],
          downstream: [{ symbol: 'take', callers: [], endpoints_affected: endpoints, crons_affected: [] }],
          impacted_endpoints: endpoints,
          degraded: true,
          reason: 'no_data',
          summary: 'x',
        }),
    });
    const r = await getBlastRadius.handler(deps)({ repo: REPO, pr: 3 });
    expect(structured<{ truncated: boolean }>(r).truncated).toBe(true);
    expect(textOf(r).length).toBeLessThanOrEqual(24_000);
  });

  it('sanitises and caps the degraded reason', async () => {
    const { deps } = makeDeps({
      [`GET /pulls/${PR_ID}/blast`]: () =>
        json({ changed_symbols: [], downstream: [], impacted_endpoints: [], degraded: true, reason: `no\u202Edata ${'x'.repeat(100)}`, summary: 'x' }),
    });
    const out = structured<{ reason: string }>(await getBlastRadius.handler(deps)({ repo: REPO, pr: 3 }));
    expect(out.reason).not.toContain('\u202E');
    expect(out.reason.length).toBeLessThanOrEqual(60);
  });

  it('unknown PR → pr_not_found, no blast call', async () => {
    const { deps, requests } = makeDeps();
    const r = await getBlastRadius.handler(deps)({ repo: REPO, pr: 999 });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/PR #999 was not found/);
    expect(requests.some((q) => q.path.endsWith('/blast'))).toBe(false);
  });
});
