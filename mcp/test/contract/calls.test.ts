import { afterEach, describe, expect, it } from 'vitest';
import { json } from '../helpers/fake-fetch.js';
import { PR_ID, REPO } from '../helpers/deps.js';
import { connectClient } from '../helpers/mcp-client.js';

/**
 * `tools/call` through a real MCP client (plan AC-2, AC-7, §10 contract layer):
 * the SDK validates structuredContent against each declared outputSchema, the
 * text block equals the compact JSON, and nothing forbidden ever leaks.
 */

const FORBIDDEN = [
  'system_prompt',
  'systemPrompt',
  'output_schema',
  'SYSTEM-PROMPT-MARKER',
  'OUTPUT-SCHEMA-MARKER',
  'RUN-ERROR-MARKER',
  'SUGGESTION-MARKER',
  'SNIPPET-MARKER',
  'DRIVER-LEAK-MARKER',
  'ui_url',
  'sk-',
  'ghp_',
  'Bearer',
];

type CallResult = { isError?: boolean; content: { type: string; text: string }[]; structuredContent?: unknown };

let ctx: Awaited<ReturnType<typeof connectClient>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const call = async (name: string, args: Record<string, unknown>, routes = {}) => {
  ctx = await connectClient(routes);
  return (await ctx.client.callTool({ name, arguments: args })) as CallResult;
};

const assertClean = (r: CallResult) => {
  const all = JSON.stringify(r);
  for (const f of FORBIDDEN) expect(all, `leaked "${f}"`).not.toContain(f);
};

describe('tools/call contract', () => {
  it.each([
    ['list_agents', {}],
    ['get_findings', { repo: REPO, pr: 3 }],
    ['get_conventions', { repo: REPO }],
  ])('%s → structured result + identical compact JSON text, nothing forbidden', async (name, args) => {
    const r = await call(name, args);
    expect(r.isError, JSON.stringify(r)).toBeFalsy();
    expect(r.structuredContent).toBeTruthy();
    expect(r.content).toHaveLength(1);
    expect(r.content[0]?.type).toBe('text');
    expect(r.content[0]?.text).toBe(JSON.stringify(r.structuredContent));
    assertClean(r);
  });

  it('run_agent_on_pr → done outcome through the protocol', async () => {
    let started = false;
    const run = {
      run_id: '309d1884-2370-43c7-ac31-1cfb85ad90a9',
      agent_id: '9439360e-72e7-4982-8b6a-5a9ee6fdc0a3',
      agent_name: 'General Reviewer',
    };
    const r = await call(
      'run_agent_on_pr',
      { repo: REPO, pr: 3, agent: 'General Reviewer' },
      {
        [`POST /pulls/${PR_ID}/review`]: () => {
          started = true;
          return json({ pr_id: PR_ID, runs: [run], reviews: [] });
        },
      },
    );
    expect(started).toBe(true);
    expect(r.isError, JSON.stringify(r)).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ status: 'done', started: 1, attached: 0, verdict: 'comment' });
    assertClean(r);
  });

  it('get_blast_radius → the blast radius of the PR', async () => {
    const r = await call('get_blast_radius', { repo: REPO, pr: 3 });
    expect(r.isError, JSON.stringify(r)).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ repo: REPO, pr: 3, degraded: false, impacted_endpoints: ['POST /pay'] });
    assertClean(r);
  });

  it.each([
    ['get_findings', { repo: 'not-a-repo', pr: 3 }, 'use "owner/name" of a repo imported in DevDigest'],
    ['get_findings', { repo: REPO, pr: 0 }, 'use the PR number, e.g. 42'],
    ['run_agent_on_pr', { repo: REPO, pr: 3, agent: '' }, 'use a name or id from list_agents, or "all"'],
    ['run_agent_on_pr', { repo: REPO, pr: 3, agent: 'x', wait_seconds: 601 }, 'use whole seconds 0-600'],
    ['get_findings', { repo: REPO, pr: 3, run_id: 'nope' }, 'use a run_id returned by run_agent_on_pr or get_findings'],
    ['get_findings', { repo: REPO, pr: 3, wait_seconds: 61 }, 'use whole seconds 0-60'],
  ])('invalid input to %s → isError naming the next step', async (name, args, hint) => {
    const r = await call(name, args);
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain('Input validation error');
    expect(r.content[0]?.text).toContain(hint);
  });

  it('unknown extra argument is rejected (additionalProperties:false)', async () => {
    const r = await call('get_conventions', { repo: REPO, include_candidates: true });
    expect(r.isError).toBe(true);
  });

  it('API 500 → generic error text, marker never forwarded', async () => {
    const r = await call('list_agents', {}, { 'GET /agents': () => json({ message: 'DRIVER-LEAK-MARKER' }, 500) });
    expect(r.isError).toBe(true);
    assertClean(r);
  });
});
