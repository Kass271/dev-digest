import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Opt-in live tests (plan S6, AC-16): the BUILT server over stdio against a
 * running DevDigest dev stack. Skipped when `GET /health` fails. The one paid
 * case (a real review run) runs only with DEVDIGEST_MCP_LIVE_RUN=1 — a
 * test-only flag that the server never reads.
 *
 *   ./scripts/dev.sh            # in ONE checkout
 *   cd mcp && npm run build && npm run test:live
 */

const API = process.env['DEVDIGEST_API_URL'] || 'http://127.0.0.1:3001';
const PAID = process.env['DEVDIGEST_MCP_LIVE_RUN'] === '1';
const ENTRY = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
// Seeded demo data (server/src/db/seed.ts): its diff is empty, so a run is cheap and yields 0 findings.
const DEMO_REPO = 'acme/payments-api';
const DEMO_PR = 482;

const apiUp = await fetch(`${API}/health`, { signal: AbortSignal.timeout(2_000) })
  .then((r) => r.ok)
  .catch(() => false);
if (!apiUp) process.stderr.write(`live tests skipped: DevDigest API not reachable at ${API} (start ./scripts/dev.sh)\n`);

type CallResult = { isError?: boolean; content: { text: string }[]; structuredContent?: Record<string, unknown> };

describe.skipIf(!apiUp || !existsSync(ENTRY))('live: devdigest-mcp over stdio against the dev API', () => {
  let client: Client;
  const stderr: string[] = [];

  beforeAll(async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [ENTRY],
      env: { PATH: process.env['PATH'] ?? '', DEVDIGEST_API_URL: API, DEVDIGEST_MCP_RUN_WAIT_SECONDS: '120' },
      stderr: 'pipe',
    });
    transport.stderr?.on('data', (d: Buffer) => stderr.push(d.toString()));
    client = new Client({ name: 'live-test', version: '0' });
    await client.connect(transport);
  });
  afterAll(async () => {
    await client?.close();
  });

  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await client.callTool({ name, arguments: args }, { timeout: 180_000 })) as CallResult;

  it('lists the five tools and at least one agent', async () => {
    expect((await client.listTools()).tools).toHaveLength(5);
    const r = await call('list_agents');
    expect(r.isError, r.content[0]?.text).toBeFalsy();
    expect((r.structuredContent?.['agents'] as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(r)).not.toContain('system_prompt');
  });

  it('get_conventions on the seeded repo succeeds (possibly empty)', async () => {
    const r = await call('get_conventions', { repo: DEMO_REPO });
    expect(r.isError, r.content[0]?.text).toBeFalsy();
    expect(r.structuredContent?.['skill_name']).toBe('repo-conventions');
  });

  it('get_findings on the seeded PR returns a valid outcome', async () => {
    const r = await call('get_findings', { repo: DEMO_REPO, pr: DEMO_PR });
    expect(r.isError, r.content[0]?.text).toBeFalsy();
    expect(['done', 'running', 'partial', 'failed', 'cancelled', 'no_runs']).toContain(r.structuredContent?.['status']);
  });

  it('unknown repo → repo_not_found listing the seeded repo', async () => {
    const r = await call('get_findings', { repo: 'nobody/nothing', pr: 1 });
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain(DEMO_REPO);
  });

  it('a POST without Origin passes the local-only guard (4xx for an invalid body, not 403) — no run started', async () => {
    // Same Node fetch the MCP uses (U7). The body fails the RunRequest schema (`all` must be a boolean),
    // so it is rejected before any target is resolved: nothing can be started or spent.
    const repos = (await (await fetch(`${API}/repos`)).json()) as { id: string; full_name: string }[];
    const repo = repos.find((x) => x.full_name === DEMO_REPO);
    expect(repo).toBeTruthy();
    const pulls = (await (await fetch(`${API}/repos/${repo?.id}/pulls`)).json()) as { id: string; number: number }[];
    const pr = pulls.find((p) => p.number === DEMO_PR);
    expect(pr).toBeTruthy();
    const res = await fetch(`${API}/pulls/${pr?.id}/review`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"all":"no"}',
    });
    expect(res.status).not.toBe(403);
    expect([400, 422]).toContain(res.status);
  });

  it.skipIf(!PAID)(
    'PAID: run_agent_on_pr runs one agent on the seeded PR and returns a verdict',
    async () => {
      const agents = (await call('list_agents')).structuredContent?.['agents'] as { name: string; enabled: boolean }[];
      const agent = agents.find((a) => a.enabled)?.name as string;
      const started = Date.now();
      const r = await call('run_agent_on_pr', { repo: DEMO_REPO, pr: DEMO_PR, agent, wait_seconds: 120 });
      const out = r.structuredContent as Record<string, unknown>;
      process.stderr.write(
        `live run: agent=${agent} status=${String(out?.['status'])} started=${String(out?.['started'])} ` +
          `attached=${String(out?.['attached'])} verdict=${String(out?.['verdict'])} findings=${String(out?.['findings_total'])} ` +
          `in ${Math.round((Date.now() - started) / 1000)} s\n`,
      );
      expect(r.isError, r.content[0]?.text).toBeFalsy();
      expect(['done', 'running']).toContain(out['status']);
      expect(Number(out['started']) + Number(out['attached'])).toBe(1);
      if (out['status'] === 'done') expect(out['verdict']).not.toBeNull();
      else expect(String(out['next'])).toMatch(/^get_findings\(/);
    },
    200_000,
  );

  it('logs went to stderr as JSON lines', () => {
    const lines = stderr.join('').split('\n').filter(Boolean);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(() => JSON.parse(l)).not.toThrow();
  });
});
