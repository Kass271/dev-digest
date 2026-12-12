import { describe, expect, it } from 'vitest';
import { ApiError, DevDigestApi, toToolError, type FetchLike } from '../../src/api/client.js';
import { ToolError } from '../../src/errors.js';
import { fakeFetch, fixture, json } from '../helpers/fake-fetch.js';

const BASE = 'http://127.0.0.1:3001';
const PR = 'f1377fa4-0faf-470a-b1d4-973759e3c22d';

const apiWith = (f: FetchLike, timeoutMs = 1_000) => new DevDigestApi({ baseUrl: BASE, fetch: f, timeoutMs, syncTimeoutMs: timeoutMs });

async function failureOf(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected the call to fail');
}

describe('DevDigestApi — parsing', () => {
  it('strips agent fields the MCP must never see (system_prompt, output_schema)', async () => {
    const { fetch } = fakeFetch({ 'GET /agents': () => json(fixture('agents')) });
    const agents = await apiWith(fetch).listAgents();
    expect(agents).toHaveLength(3);
    expect(agents[0]).toEqual({
      id: '9439360e-72e7-4982-8b6a-5a9ee6fdc0a3',
      name: 'General Reviewer',
      description: 'Reviews a PR diff for bugs, correctness, and clarity.',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      enabled: true,
    });
    const text = JSON.stringify(agents);
    expect(text).not.toContain('SYSTEM-PROMPT-MARKER');
    expect(text).not.toContain('OUTPUT-SCHEMA-MARKER');
    expect(text).not.toContain('system_prompt');
  });

  it('drops run errors, finding suggestions and convention snippets', async () => {
    const { fetch } = fakeFetch({
      [`GET /pulls/${PR}/runs`]: () => json(fixture('runs')),
      [`GET /pulls/${PR}/reviews`]: () => json(fixture('reviews')),
      'GET /repos/r1/conventions': () => json(fixture('conventions')),
    });
    const api = apiWith(fetch);
    const text = JSON.stringify([await api.listRuns(PR), await api.listReviews(PR), await api.listConventions('r1')]);
    expect(text).not.toContain('RUN-ERROR-MARKER');
    expect(text).not.toContain('SUGGESTION-MARKER');
    expect(text).not.toContain('SNIPPET-MARKER');
  });

  it('parses every endpoint fixture', async () => {
    const { fetch, requests } = fakeFetch({
      'GET /repos': () => json(fixture('repos')),
      'GET /repos/r1/pulls': () => json(fixture('pulls')),
      [`GET /pulls/${PR}`]: () => json({ anything: true }),
      [`GET /pulls/${PR}/runs/active`]: () => json(fixture('active-runs')),
      [`POST /pulls/${PR}/review`]: () => json(fixture('start-run')),
    });
    const api = apiWith(fetch);
    expect((await api.listRepos()).map((r) => r.full_name)).toEqual(['acme/payments-api', 'Kass271/dev-digest']);
    expect((await api.listPulls('r1')).map((p) => [p.number, p.head_sha.slice(0, 8)])).toEqual([
      [3, 'f3b377ea'],
      [2, '78e990e8'],
    ]);
    await expect(api.warmPull(PR)).resolves.toBeUndefined();
    expect((await api.activeRuns(PR))[0]?.ran_at).toBe('2026-12-06T15:27:25.725Z');
    const started = await api.startReview(PR, { agentId: '9439360e-72e7-4982-8b6a-5a9ee6fdc0a3' });
    expect(started.runs[0]?.run_id).toBe('bbbbbbbb-0000-4000-8000-000000000002');

    const post = requests.find((r) => r.method === 'POST');
    expect(post?.body).toEqual({ agentId: '9439360e-72e7-4982-8b6a-5a9ee6fdc0a3' });
    expect(post?.headers['content-type']).toBe('application/json');
    expect(post?.headers['origin']).toBeUndefined();
  });

  it('encodes ids used as path segments', async () => {
    const { fetch, requests } = fakeFetch({});
    await failureOf(apiWith(fetch).listRuns('../agents'));
    expect(requests[0]?.path).toBe('/pulls/..%2Fagents/runs');
  });
});

describe('DevDigestApi — failures', () => {
  it('never follows redirects off the API origin', async () => {
    const inits: RequestInit[] = [];
    const f: FetchLike = async (_input, init) => {
      inits.push(init);
      return json([]);
    };
    await apiWith(f).listAgents();
    await apiWith(f).startReview(PR, { all: true }).catch(() => undefined);
    expect(inits.length).toBeGreaterThanOrEqual(2);
    for (const init of inits) expect(init.redirect).toBe('error');
  });

  it('connection refused → unreachable', async () => {
    const refused: FetchLike = async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    };
    const err = await failureOf(apiWith(refused).listAgents());
    expect(err.kind).toBe('unreachable');
    expect(err.step).toBe('listing agents');
  });

  it('own timeout → timeout', async () => {
    const hang: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    const err = await failureOf(apiWith(hang, 20).listAgents());
    expect(err.kind).toBe('timeout');
  });

  it('caller abort propagates as an abort, not an ApiError', async () => {
    const hang: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    const ctl = new AbortController();
    const p = apiWith(hang, 5_000).listAgents(ctl.signal);
    ctl.abort(new Error('client cancelled'));
    await expect(p).rejects.toThrow('client cancelled');
  });

  it.each([403, 404, 422, 429, 500, 503])('HTTP %i → http error with status', async (status) => {
    const { fetch } = fakeFetch({ 'GET /agents': () => json({ error: { message: 'boom' } }, status) });
    const err = await failureOf(apiWith(fetch).listAgents());
    expect(err.kind).toBe('http');
    expect(err.status).toBe(status);
    expect(err.isNotFound).toBe(status === 404);
  });

  it('invalid JSON or wrong shape → bad_shape', async () => {
    const { fetch } = fakeFetch({
      'GET /agents': () => new Response('<html>', { status: 200 }),
      'GET /repos': () => json([{ id: 1 }]),
    });
    expect((await failureOf(apiWith(fetch).listAgents())).kind).toBe('bad_shape');
    expect((await failureOf(apiWith(fetch).listRepos())).kind).toBe('bad_shape');
  });
});

describe('toToolError', () => {
  const MARKER = 'DRIVER-LEAK-MARKER duplicate key value violates unique constraint';

  it('never forwards 5xx body text', async () => {
    const { fetch } = fakeFetch({ 'GET /agents': () => json({ error: { message: MARKER }, message: MARKER }, 500) });
    const err = await failureOf(apiWith(fetch).listAgents());
    const tool = toToolError(err, BASE);
    expect(tool).toBeInstanceOf(ToolError);
    expect(tool.code).toBe('api_error');
    expect(tool.message).not.toContain('DRIVER-LEAK-MARKER');
    expect(tool.message).toContain('HTTP 500 / server');
    expect(tool.message).toContain('"listing agents"');
  });

  it.each([
    [new ApiError('unreachable', 'listing PRs'), 'api_unreachable', /did not answer at http:\/\/127\.0\.0\.1:3001 \(listing PRs\)/],
    [new ApiError('timeout', 'listing PRs'), 'api_unreachable', /\.\/scripts\/dev\.sh/],
    [new ApiError('http', 'starting the review', 429), 'rate_limited', /Wait about 60 s/],
    [new ApiError('http', 'listing agents', 403), 'api_error', /HTTP 403 \/ forbidden/],
    [new ApiError('http', 'starting the review', 422), 'api_error', /HTTP 422 \/ rejected/],
    [new ApiError('bad_shape', 'reading findings', 200), 'api_error', /\(bad_shape\).*cd mcp && npm ci/],
  ] as const)('%s → %s', (err, code, message) => {
    const tool = toToolError(err, BASE);
    expect(tool.code).toBe(code);
    expect(tool.message).toMatch(message);
  });
});

describe('DevDigestApi — body read after a 200', () => {
  // A 200 whose body never finishes until the request signal aborts.
  const stalledBody: FetchLike = async (_input, init) =>
    ({
      ok: true,
      status: 200,
      body: null,
      json: () =>
        new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })),
    }) as unknown as Response;

  it('a timeout during the body read is a timeout, not bad_shape', async () => {
    const err = await failureOf(apiWith(stalledBody, 20).getBlast(PR));
    expect(err.kind).toBe('timeout');
  });

  it('a caller abort during the body read is rethrown as the abort, not an ApiError', async () => {
    const ctl = new AbortController();
    const p = apiWith(stalledBody, 5_000).getBlast(PR, ctl.signal);
    setTimeout(() => ctl.abort(new Error('cancelled by caller')), 10);
    await expect(p).rejects.toThrow('cancelled by caller');
    await expect(p).rejects.not.toBeInstanceOf(ApiError);
  });
});
