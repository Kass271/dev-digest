import { describe, expect, it } from 'vitest';
import type { ReviewOutcome } from '../../src/domain/mappers.js';
import { getFindings } from '../../src/tools/get-findings.js';
import { fixture, json } from '../helpers/fake-fetch.js';
import { GENERAL_ID, PR_ID, REPO, SECURITY_ID, makeDeps, structured, textOf } from '../helpers/deps.js';

const runRow = (run_id: string, agent_id: string, agent_name: string, status: string, ran_at: string) => ({
  run_id,
  agent_id,
  agent_name,
  provider: 'openrouter',
  model: 'm',
  status,
  error: null,
  duration_ms: 1000,
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: 0,
  findings_count: 0,
  grounding: null,
  ran_at,
  score: status === 'done' ? 90 : null,
  blockers: 0,
});

const R_NEW = '11111111-1111-4111-8111-111111111111';
const R_OLD = '22222222-2222-4222-8222-222222222222';
const R_SEC = '33333333-3333-4333-8333-333333333333';

describe('get_findings', () => {
  it('latest run per agent: verdict and concise findings', async () => {
    const { deps } = makeDeps();
    const r = await getFindings.handler(deps)({ repo: REPO, pr: 3 });
    const out = structured<ReviewOutcome>(r);
    expect(out).toMatchObject({ status: 'done', repo: REPO, pr: 3, verdict: 'comment', score: 88, next: null });
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]).toMatchObject({ agent: 'General Reviewer', severity: 'WARNING', file: 'server/src/modules/intent/helpers.ts' });
    expect(out.findings[0]?.rationale).not.toContain('Second paragraph');
    expect(textOf(r)).not.toMatch(/SUGGESTION-MARKER|RUN-ERROR-MARKER/);
  });

  it('keeps only the newest run of each agent', async () => {
    const { deps } = makeDeps({
      [`GET /pulls/${PR_ID}/runs`]: () =>
        json([
          runRow(R_NEW, GENERAL_ID, 'General Reviewer', 'done', '2026-12-06T15:00:00Z'),
          runRow(R_SEC, SECURITY_ID, 'Security Reviewer', 'failed', '2026-12-06T14:00:00Z'),
          runRow(R_OLD, GENERAL_ID, 'General Reviewer', 'done', '2026-12-05T10:00:00Z'),
        ]),
      [`GET /pulls/${PR_ID}/reviews`]: () => json([]),
    });
    const out = structured<ReviewOutcome>(await getFindings.handler(deps)({ repo: REPO, pr: 3 }));
    expect(out.runs.map((r) => [r.run_id, r.status])).toEqual([
      [R_NEW, 'done'],
      [R_SEC, 'failed'],
    ]);
  });

  it('agent filter and run_id selection', async () => {
    const routes = {
      [`GET /pulls/${PR_ID}/runs`]: () =>
        json([
          runRow(R_NEW, GENERAL_ID, 'General Reviewer', 'done', '2026-12-06T15:00:00Z'),
          runRow(R_SEC, SECURITY_ID, 'Security Reviewer', 'failed', '2026-12-06T14:00:00Z'),
        ]),
      [`GET /pulls/${PR_ID}/reviews`]: () => json([]),
    };
    const a = makeDeps(routes);
    const byAgent = structured<ReviewOutcome>(await getFindings.handler(a.deps)({ repo: REPO, pr: 3, agent: 'security reviewer' }));
    expect(byAgent.runs.map((r) => r.run_id)).toEqual([R_SEC]);
    expect(byAgent.status).toBe('failed');

    const b = makeDeps(routes);
    const byRun = structured<ReviewOutcome>(await getFindings.handler(b.deps)({ repo: REPO, pr: 3, run_id: R_NEW }));
    expect(byRun.runs.map((r) => r.run_id)).toEqual([R_NEW]);
  });

  it('unknown run_id → run_not_found pointing to get_findings without run_id', async () => {
    const { deps } = makeDeps();
    const r = await getFindings.handler(deps)({ repo: REPO, pr: 3, run_id: R_OLD });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/is not a run of Kass271\/dev-digest#3\. Call get_findings without run_id/);
  });

  it('no runs → no_runs with a run_agent_on_pr next call (not an error)', async () => {
    const { deps } = makeDeps({ [`GET /pulls/${PR_ID}/runs`]: () => json([]) });
    const r = await getFindings.handler(deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' });
    expect(r.isError).toBeUndefined();
    const out = structured<ReviewOutcome>(r);
    expect(out.status).toBe('no_runs');
    expect(out.next).toBe('run_agent_on_pr(repo="Kass271/dev-digest", pr=3, agent="General Reviewer")');
  });

  it('running without wait → status running and an exact next call; no reviews request', async () => {
    const { deps, requests } = makeDeps({
      [`GET /pulls/${PR_ID}/runs`]: () => json([runRow(R_NEW, GENERAL_ID, 'General Reviewer', 'running', '2026-12-06T15:59:00Z')]),
    });
    const out = structured<ReviewOutcome>(await getFindings.handler(deps)({ repo: REPO, pr: 3 }));
    expect(out.status).toBe('running');
    expect(out.next).toBe(`get_findings(repo="Kass271/dev-digest", pr=3, run_id="${R_NEW}", wait_seconds=60)`);
    expect(requests.some((q) => q.path.endsWith('/reviews'))).toBe(false);
  });

  it('wait_seconds polls until the run finishes', async () => {
    let calls = 0;
    const { deps, requests } = makeDeps({
      [`GET /pulls/${PR_ID}/runs`]: () => {
        calls++;
        const status = calls < 3 ? 'running' : 'done';
        return json([{ ...runRow('309d1884-2370-43c7-ac31-1cfb85ad90a9', GENERAL_ID, 'General Reviewer', status, '2026-12-06T15:59:00Z') }]);
      },
      [`GET /pulls/${PR_ID}/reviews`]: () => json(fixture('reviews')),
    });
    const out = structured<ReviewOutcome>(await getFindings.handler(deps)({ repo: REPO, pr: 3, wait_seconds: 60 }));
    expect(out.status).toBe('done');
    expect(out.findings).toHaveLength(1);
    expect(requests.filter((q) => q.path.endsWith('/runs')).length).toBe(3);
  });

  it('min_severity filters findings', async () => {
    const { deps } = makeDeps();
    const out = structured<ReviewOutcome>(await getFindings.handler(deps)({ repo: REPO, pr: 3, min_severity: 'CRITICAL' }));
    expect(out.findings).toHaveLength(0);
    expect(out.findings_total).toBe(0);
  });

  it('unknown PR → pr_not_found listing known PRs', async () => {
    const { deps } = makeDeps();
    const r = await getFindings.handler(deps)({ repo: REPO, pr: 77 });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/^PR #77 was not found in Kass271\/dev-digest\. DevDigest knows: #3 /);
  });
});
