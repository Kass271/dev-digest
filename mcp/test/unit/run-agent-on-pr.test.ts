import { describe, expect, it } from 'vitest';
import type { ReviewOutcome } from '../../src/domain/mappers.js';
import { getFindings } from '../../src/tools/get-findings.js';
import { runAgentOnPr } from '../../src/tools/run-agent-on-pr.js';
import { fixture, json } from '../helpers/fake-fetch.js';
import { GENERAL_ID, PR_ID, REPO, REPO_ID, SECURITY_ID, makeDeps, structured, textOf } from '../helpers/deps.js';

type RunOutcome = ReviewOutcome & { started: number; attached: number };

interface FakeRun {
  run_id: string;
  agent_id: string;
  agent_name: string;
  status: 'running' | 'done' | 'failed';
  ran_at: string;
  /** Number of `GET /runs` polls after which the run is done. */
  doneAfterPolls: number;
}

const AGENT_NAMES: Record<string, string> = { [GENERAL_ID]: 'General Reviewer', [SECURITY_ID]: 'Security Reviewer' };

/**
 * Stateful fake of the review endpoints: POST creates running runs, `runs/active`
 * lists the running ones, `runs` advances them, `reviews` returns one review per done run.
 */
function reviewApi(opts: { doneAfterPolls?: number; preexisting?: FakeRun[]; headSha?: () => string } = {}) {
  const runs: FakeRun[] = [...(opts.preexisting ?? [])];
  let polls = 0;
  let seq = 0;
  const env = makeDeps({
    [`GET /repos/${REPO_ID}/pulls`]: () =>
      json(
        (fixture('pulls') as { number: number }[]).map((p) =>
          p.number === 3 && opts.headSha ? { ...p, head_sha: opts.headSha() } : p,
        ),
      ),
    [`GET /pulls/${PR_ID}/runs/active`]: () =>
      json(runs.filter((r) => r.status === 'running').map(({ run_id, agent_id, agent_name, ran_at }) => ({ run_id, agent_id, agent_name, ran_at }))),
    [`POST /pulls/${PR_ID}/review`]: async (req) => {
      // Yield so a parallel call can reach its own check-active while this POST is "in flight".
      await new Promise((r) => setTimeout(r, 5));
      const body = req.body as { agentId?: string; all?: boolean };
      const ids = body.all ? [GENERAL_ID, SECURITY_ID] : [body.agentId as string];
      const created = ids.map((agent_id) => {
        seq++;
        const run: FakeRun = {
          run_id: `0000000${seq}-0000-4000-8000-000000000000`.slice(-36).padStart(36, '0'),
          agent_id,
          agent_name: AGENT_NAMES[agent_id] ?? 'Agent',
          status: 'running',
          ran_at: new Date(env.now()).toISOString(),
          doneAfterPolls: polls + (opts.doneAfterPolls ?? 1),
        };
        runs.push(run);
        return run;
      });
      return json({ pr_id: PR_ID, runs: created.map(({ run_id, agent_id, agent_name }) => ({ run_id, agent_id, agent_name })), reviews: [] });
    },
    [`GET /pulls/${PR_ID}/runs`]: () => {
      polls++;
      for (const r of runs) if (r.status === 'running' && polls >= r.doneAfterPolls) r.status = 'done';
      return json(
        [...runs].reverse().map((r) => ({
          run_id: r.run_id,
          agent_id: r.agent_id,
          agent_name: r.agent_name,
          status: r.status,
          findings_count: r.status === 'done' ? 1 : null,
          ran_at: r.ran_at,
          score: r.status === 'done' ? 80 : null,
          error: 'RUN-ERROR-MARKER',
        })),
      );
    },
    [`GET /pulls/${PR_ID}/reviews`]: () =>
      json(
        runs
          .filter((r) => r.status === 'done')
          .map((r) => ({
            id: `rev-${r.run_id}`,
            pr_id: PR_ID,
            agent_id: r.agent_id,
            run_id: r.run_id,
            agent_name: r.agent_name,
            kind: 'review',
            verdict: r.agent_id === SECURITY_ID ? 'request_changes' : 'comment',
            summary: 's',
            score: r.agent_id === SECURITY_ID ? 40 : 80,
            model: 'm',
            created_at: '2026-12-06T16:00:00Z',
            findings: [
              {
                id: `f-${r.run_id}`,
                severity: r.agent_id === SECURITY_ID ? 'CRITICAL' : 'WARNING',
                category: 'bug',
                title: `finding from ${r.agent_name}`,
                file: 'src/a.ts',
                start_line: 1,
                end_line: 2,
                rationale: 'Because.',
                suggestion: 'SUGGESTION-MARKER',
                confidence: 0.9,
                review_id: `rev-${r.run_id}`,
                accepted_at: null,
                dismissed_at: null,
              },
            ],
          })),
      ),
  });
  const posts = () => env.requests.filter((r) => r.method === 'POST');
  return { ...env, runs, posts };
}

const minutesAgo = (now: number, m: number) => new Date(now - m * 60_000).toISOString();

describe('run_agent_on_pr', () => {
  it('starts one run for a named agent, waits, and returns the concise outcome', async () => {
    const api = reviewApi({ doneAfterPolls: 2 });
    const r = await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'general reviewer' });
    const out = structured<RunOutcome>(r);
    expect(r.isError).toBeUndefined();
    expect(out).toMatchObject({ status: 'done', verdict: 'comment', score: 80, started: 1, attached: 0, next: null });
    expect(out.findings).toEqual([expect.objectContaining({ agent: 'General Reviewer', title: 'finding from General Reviewer' })]);
    expect(api.posts()).toHaveLength(1);
    expect(api.posts()[0]?.body).toEqual({ agentId: GENERAL_ID }); // always a uuid, never the name
    expect(textOf(r)).not.toMatch(/SUGGESTION-MARKER|RUN-ERROR-MARKER/);
  });

  it('warms the PR (GET /pulls/:id) after the list sync and before the POST', async () => {
    const api = reviewApi();
    await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' });
    const order = api.requests.map((q) => `${q.method} ${q.path}`);
    const sync = order.indexOf(`GET /repos/${REPO_ID}/pulls`);
    const warm = order.indexOf(`GET /pulls/${PR_ID}`);
    const post = order.indexOf(`POST /pulls/${PR_ID}/review`);
    expect(sync).toBeGreaterThanOrEqual(0);
    expect(warm).toBeGreaterThan(sync);
    expect(post).toBeGreaterThan(warm);
  });

  it('budget exhausted → status running (not an error) with an exact next call', async () => {
    const api = reviewApi({ doneAfterPolls: 1_000 });
    const r = await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer', wait_seconds: 9 });
    expect(r.isError).toBeUndefined();
    const out = structured<RunOutcome>(r);
    expect(out.status).toBe('running');
    const runId = out.runs[0]?.run_id as string;
    expect(out.next).toBe(`get_findings(repo="Kass271/dev-digest", pr=3, run_id="${runId}", wait_seconds=60)`);
  });

  it('default wait budget comes from config (90 s)', async () => {
    const api = reviewApi({ doneAfterPolls: 1_000 });
    const start = api.now();
    await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' });
    expect(api.now() - start).toBeLessThanOrEqual(90_000);
    expect(api.now() - start).toBeGreaterThanOrEqual(87_000);
  });

  // ---- C-8 required tests --------------------------------------------------------

  it('C-8 re-sync after head change: every call re-lists PRs; a read tool in between does not', async () => {
    let head = 'aaaaaaaa00000000000000000000000000000000';
    const api = reviewApi({ headSha: () => head });
    const listCalls = () => api.requests.filter((q) => q.path === `/repos/${REPO_ID}/pulls`).length;

    await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' });
    expect(listCalls()).toBe(1);

    // A read tool within the TTL uses the cache refreshed by the write path.
    const read = await getFindings.handler(api.deps)({ repo: REPO, pr: 3 });
    expect(read.isError).toBeFalsy();
    expect(listCalls()).toBe(1);

    head = 'bbbbbbbb00000000000000000000000000000000'; // new push on GitHub
    await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' });
    expect(listCalls()).toBe(2);
    expect((await api.deps.resolver.resolvePr(await api.deps.resolver.resolveRepo(REPO), 3)).head_sha).toBe(head);
  });

  it('C-8 stale run not attached: running for 46 min → new run + notice', async () => {
    const env = reviewApi();
    env.runs.push({
      run_id: '99999999-9999-4999-8999-999999999999',
      agent_id: GENERAL_ID,
      agent_name: 'General Reviewer',
      status: 'running',
      ran_at: minutesAgo(env.now(), 46),
      doneAfterPolls: Number.POSITIVE_INFINITY,
    });
    const out = structured<RunOutcome>(await runAgentOnPr.handler(env.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' }));
    expect(env.posts()).toHaveLength(1);
    expect(out).toMatchObject({ started: 1, attached: 0 });
    expect(out.notices).toContain(
      'A run of General Reviewer started 46 min ago is still marked running and looks stuck; started a new run.',
    );
  });

  it('C-8 fresh run is attached: running for 44 min → zero POSTs', async () => {
    const env = reviewApi();
    env.runs.push({
      run_id: '99999999-9999-4999-8999-999999999999',
      agent_id: GENERAL_ID,
      agent_name: 'General Reviewer',
      status: 'running',
      ran_at: minutesAgo(env.now(), 44),
      doneAfterPolls: 1,
    });
    const out = structured<RunOutcome>(await runAgentOnPr.handler(env.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' }));
    expect(env.posts()).toHaveLength(0);
    expect(out).toMatchObject({ started: 0, attached: 1, status: 'done' });
    expect(out.runs[0]?.run_id).toBe('99999999-9999-4999-8999-999999999999');
  });

  it('C-8 parallel calls on one PR give one POST', async () => {
    const api = reviewApi({ doneAfterPolls: 3 });
    const handler = runAgentOnPr.handler(api.deps);
    const [a, b] = await Promise.all([
      handler({ repo: REPO, pr: 3, agent: 'General Reviewer' }),
      handler({ repo: REPO, pr: 3, agent: 'General Reviewer' }),
    ]);
    expect(api.posts()).toHaveLength(1);
    const outs = [structured<RunOutcome>(a), structured<RunOutcome>(b)];
    expect(outs.map((o) => o.started).sort()).toEqual([0, 1]);
    expect(outs.map((o) => o.attached).sort()).toEqual([0, 1]);
    expect(outs[0]?.runs[0]?.run_id).toBe(outs[1]?.runs[0]?.run_id);
    expect(api.deps.limiter.count()).toBe(1);
  });

  it('C-8 all with N agents records N starts; a call that would exceed the limit is refused before any POST', async () => {
    const api = reviewApi();
    const handler = runAgentOnPr.handler(api.deps);

    const first = structured<RunOutcome>(await handler({ repo: REPO, pr: 3, agent: 'all' }));
    expect(api.posts()).toHaveLength(1);
    expect(api.posts()[0]?.body).toEqual({ all: true });
    expect(first.started).toBe(2);
    expect(api.deps.limiter.count()).toBe(2);
    expect(first.verdict).toBe('request_changes');
    expect(first.findings.map((f) => f.agent)).toEqual(['Security Reviewer', 'General Reviewer']);

    // Fill up to 10 runs: 4 more "all" calls of 2 runs each.
    for (let i = 0; i < 4; i++) await handler({ repo: REPO, pr: 3, agent: 'all' });
    expect(api.deps.limiter.count()).toBe(10);
    const postsBefore = api.posts().length;

    const refused = await handler({ repo: REPO, pr: 3, agent: 'all' });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toMatch(/already started 10 review runs .*limit 10.*would start 2 more/);
    expect(api.posts()).toHaveLength(postsBefore);
  });

  it('F-2 reserves the runs before the POST, so a parallel call on another PR sees them', async () => {
    const api = reviewApi();
    const pending = runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'all' });
    while (api.posts().length === 0) await new Promise((r) => setTimeout(r, 0));
    expect(api.deps.limiter.count()).toBe(2); // POST in flight, runs already counted
    await pending;
    expect(api.deps.limiter.count()).toBe(2); // settled, not double-counted
  });

  it('F-2 a POST the API refuses (4xx) releases the reservation', async () => {
    const env = makeDeps({ [`POST /pulls/${PR_ID}/review`]: () => json({ error: 'bad' }, 400) });
    const r = await runAgentOnPr.handler(env.deps)({ repo: REPO, pr: 3, agent: 'all' });
    expect(r.isError).toBe(true);
    expect(env.deps.limiter.count()).toBe(0);
  });

  it('F-3 a POST that fails without an answer keeps the reservation (runs may have started)', async () => {
    for (const fail of [
      () => {
        throw new TypeError('fetch failed');
      },
      () => json({ error: 'boom' }, 502),
    ]) {
      const env = makeDeps({ [`POST /pulls/${PR_ID}/review`]: fail });
      const r = await runAgentOnPr.handler(env.deps)({ repo: REPO, pr: 3, agent: 'all' });
      expect(r.isError).toBe(true);
      expect(env.deps.limiter.count()).toBe(2);
    }
  });

  it('F-2 settles the reservation to the runs the API actually started', async () => {
    const env = makeDeps({
      [`POST /pulls/${PR_ID}/review`]: () =>
        json({ pr_id: PR_ID, runs: [{ run_id: '11111111-1111-4111-8111-111111111111', agent_id: GENERAL_ID, agent_name: 'General Reviewer' }], reviews: [] }),
    });
    await runAgentOnPr.handler(env.deps)({ repo: REPO, pr: 3, agent: 'all', wait_seconds: 0 });
    expect(env.deps.limiter.count()).toBe(1);
  });

  it('all: attaches when every enabled agent already has a fresh run', async () => {
    const env = reviewApi();
    for (const [i, id] of [GENERAL_ID, SECURITY_ID].entries()) {
      env.runs.push({
        run_id: `7777777${i}-7777-4777-8777-777777777777`,
        agent_id: id,
        agent_name: AGENT_NAMES[id] as string,
        status: 'running',
        ran_at: minutesAgo(env.now(), 1),
        doneAfterPolls: 1,
      });
    }
    const out = structured<RunOutcome>(await runAgentOnPr.handler(env.deps)({ repo: REPO, pr: 3, agent: 'all' }));
    expect(env.posts()).toHaveLength(0);
    expect(out).toMatchObject({ started: 0, attached: 2 });
  });

  it.each([
    ['Docs Reviewer', /is disabled/],
    ['Nobody', /not found\. Call list_agents/],
  ])('agent %s → error before any POST', async (agent, message) => {
    const api = reviewApi();
    const r = await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(message);
    expect(api.posts()).toHaveLength(0);
  });

  it('client abort stops polling and never cancels the run', async () => {
    const api = reviewApi({ doneAfterPolls: 1_000 });
    const ctl = new AbortController();
    api.deps.sleep = async (_ms, signal) => {
      ctl.abort(new Error('client went away'));
      if (signal?.aborted) throw signal.reason;
    };
    const r = await runAgentOnPr.handler(api.deps)({ repo: REPO, pr: 3, agent: 'General Reviewer' }, ctl.signal);
    expect(r.isError).toBe(true);
    expect(textOf(r)).not.toContain('client went away');
    expect(api.requests.some((q) => q.path.includes('/cancel'))).toBe(false);
    expect(api.posts()).toHaveLength(1);
  });

  it('a failed warm-up is not fatal', async () => {
    const api = reviewApi();
    let warmHits = 0;
    const r = await runAgentOnPr.handler(
      makeDepsWith(api, {
        [`GET /pulls/${PR_ID}`]: () => {
          warmHits += 1;
          return json({ message: 'github down' }, 502);
        },
      }),
    )({ repo: REPO, pr: 3, agent: 'General Reviewer' });
    expect(warmHits).toBe(1); // the override really fired
    expect(structured<RunOutcome>(r).status).toBe('done');
  });
});

/** Same stateful fake, with one route overridden by wrapping its fetch. */
function makeDepsWith(env: ReturnType<typeof reviewApi>, override: Record<string, () => Response>) {
  const base = env.deps.api as unknown as { fetchImpl: (u: string, i: RequestInit) => Promise<Response> };
  const inner = base.fetchImpl;
  base.fetchImpl = async (u, i) => {
    const key = `${(i.method ?? 'GET').toUpperCase()} ${new URL(u).pathname}`;
    return override[key] ? override[key]() : inner(u, i);
  };
  return env.deps;
}
