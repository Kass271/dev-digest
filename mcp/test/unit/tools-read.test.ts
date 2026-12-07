import { describe, expect, it } from 'vitest';
import { getBlastRadius } from '../../src/tools/get-blast-radius.js';
import { getConventions } from '../../src/tools/get-conventions.js';
import { listAgents } from '../../src/tools/list-agents.js';
import { json } from '../helpers/fake-fetch.js';
import { REPO, REPO_ID, makeDeps, structured, textOf } from '../helpers/deps.js';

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

describe('get_blast_radius (placeholder)', () => {
  it('always returns not implemented, without any API call', async () => {
    const { deps, requests } = makeDeps();
    const r = await getBlastRadius.handler(deps)({ repo: REPO, pr: 3 });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/^get_blast_radius is not implemented yet .*run_agent_on_pr or get_findings .*PR #3 in Kass271\/dev-digest/);
    expect(requests).toHaveLength(0);
    expect(getBlastRadius.config.description.startsWith('NOT IMPLEMENTED YET')).toBe(true);
    expect('outputSchema' in getBlastRadius.config).toBe(false);
  });
});
