import { describe, expect, it } from 'vitest';
import { DevDigestApi } from '../../src/api/client.js';
import { abortableSleep, normalizeStatus, waitForRuns } from '../../src/domain/wait.js';
import { fakeFetch, json } from '../helpers/fake-fetch.js';

const PR = 'pr-1';
const run = (run_id: string, status: string | null) => ({
  run_id,
  agent_id: 'a',
  agent_name: 'General Reviewer',
  status,
  findings_count: null,
  ran_at: null,
  score: null,
});

/** A fake clock: sleep advances time instantly. */
function clock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number, signal?: AbortSignal) => {
      if (signal?.aborted) throw signal.reason;
      sleeps.push(ms);
      t += ms;
    },
    sleeps,
  };
}

function apiWithSequence(states: (string | null)[][]) {
  let i = 0;
  const fake = fakeFetch({
    [`GET /pulls/${PR}/runs`]: () => {
      const s = states[Math.min(i++, states.length - 1)] ?? [];
      return json(s.map((st, k) => run(`r${k + 1}`, st)));
    },
  });
  return { api: new DevDigestApi({ baseUrl: 'http://127.0.0.1:3001', fetch: fake.fetch }), requests: fake.requests };
}

describe('normalizeStatus', () => {
  it.each([
    ['done', 'done'],
    ['failed', 'failed'],
    ['cancelled', 'cancelled'],
    ['running', 'running'],
    [null, 'running'],
    ['queued', 'running'],
  ] as const)('%s → %s', (input, out) => expect(normalizeStatus(input)).toBe(out));
});

describe('waitForRuns', () => {
  it('returns as soon as every watched run is terminal', async () => {
    const c = clock();
    const { api, requests } = apiWithSequence([
      ['running', 'running'],
      ['done', 'running'],
      ['done', 'failed'],
    ]);
    const res = await waitForRuns(api, PR, ['r1', 'r2'], { budgetMs: 60_000, intervalMs: 3_000, now: c.now, sleep: c.sleep });
    expect(res.allTerminal).toBe(true);
    expect(res.runs.map((r) => r.state)).toEqual(['done', 'failed']);
    expect(requests).toHaveLength(3);
    expect(c.sleeps).toEqual([3_000, 3_000]);
  });

  it('stops at the budget and reports still-running runs', async () => {
    const c = clock();
    const { api, requests } = apiWithSequence([['running']]);
    const res = await waitForRuns(api, PR, ['r1'], { budgetMs: 10_000, intervalMs: 3_000, now: c.now, sleep: c.sleep });
    expect(res.allTerminal).toBe(false);
    expect(res.runs[0]?.state).toBe('running');
    expect(c.now()).toBeLessThanOrEqual(10_000);
    expect(requests).toHaveLength(4); // t = 0, 3, 6, 9 s
  });

  it('budget 0 polls exactly once', async () => {
    const c = clock();
    const { api, requests } = apiWithSequence([['running']]);
    const res = await waitForRuns(api, PR, ['r1'], { budgetMs: 0, now: c.now, sleep: c.sleep });
    expect(res.allTerminal).toBe(false);
    expect(requests).toHaveLength(1);
  });

  it('a run missing from the list counts as running', async () => {
    const c = clock();
    const { api } = apiWithSequence([[]]);
    const res = await waitForRuns(api, PR, ['r-new'], { budgetMs: 0, now: c.now, sleep: c.sleep });
    expect(res.runs).toEqual([{ run_id: 'r-new', state: 'running', row: undefined }]);
  });

  it('caller abort stops polling', async () => {
    const ctl = new AbortController();
    const { api, requests } = apiWithSequence([['running']]);
    const p = waitForRuns(api, PR, ['r1'], { budgetMs: 60_000, intervalMs: 50, signal: ctl.signal });
    setTimeout(() => ctl.abort(new Error('cancelled by client')), 10);
    await expect(p).rejects.toThrow('cancelled by client');
    const seen = requests.length;
    await new Promise((r) => setTimeout(r, 80));
    expect(requests.length).toBe(seen);
  });
});

describe('abortableSleep', () => {
  it('rejects immediately when already aborted', async () => {
    const ctl = new AbortController();
    ctl.abort(new Error('x'));
    await expect(abortableSleep(1_000, ctl.signal)).rejects.toThrow('x');
  });
});
