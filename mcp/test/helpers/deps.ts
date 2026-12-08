import { DevDigestApi } from '../../src/api/client.js';
import { RunStartLimiter } from '../../src/domain/limiter.js';
import { KeyedLock } from '../../src/domain/pr-lock.js';
import { Resolver } from '../../src/domain/resolve.js';
import { silentLogger } from '../../src/log.js';
import type { ToolDeps } from '../../src/tools/common.js';
import { fakeFetch, fixture, json } from './fake-fetch.js';

export const BASE = 'http://127.0.0.1:3001';
export const REPO = 'Kass271/dev-digest';
export const REPO_ID = '275c87a8-9d2c-4086-a73e-6fa5ea6a94ed';
export const PR_ID = 'f1377fa4-0faf-470a-b1d4-973759e3c22d';
export const GENERAL_ID = '9439360e-72e7-4982-8b6a-5a9ee6fdc0a3';
export const SECURITY_ID = '17c8cf66-dfe5-4d6c-89af-c9c4c13c4d32';

/** Default routes of the fake API for PR #3 of Kass271/dev-digest. */
export function defaultRoutes(): Parameters<typeof fakeFetch>[0] {
  return {
    'GET /agents': () => json(fixture('agents')),
    'GET /repos': () => json(fixture('repos')),
    [`GET /repos/${REPO_ID}/pulls`]: () => json(fixture('pulls')),
    [`GET /repos/${REPO_ID}/conventions`]: () => json(fixture('conventions')),
    [`GET /pulls/${PR_ID}`]: () => json({ id: PR_ID }),
    [`GET /pulls/${PR_ID}/runs`]: () => json(fixture('runs')),
    [`GET /pulls/${PR_ID}/runs/active`]: () => json([]),
    [`GET /pulls/${PR_ID}/reviews`]: () => json(fixture('reviews')),
    [`GET /pulls/${PR_ID}/blast`]: () => json(fixture('blast')),
  };
}

/** Tool deps over a fake API with a controllable clock; sleep advances the clock. */
export function makeDeps(routes: Parameters<typeof fakeFetch>[0] = {}, opts: { startMs?: number; maxRuns?: number } = {}) {
  let t = opts.startMs ?? Date.parse('2026-12-06T16:00:00.000Z');
  const now = () => t;
  const fake = fakeFetch({ ...defaultRoutes(), ...routes });
  const api = new DevDigestApi({ baseUrl: BASE, fetch: fake.fetch });
  const deps: ToolDeps = {
    api,
    resolver: new Resolver(api, { now }),
    limiter: new RunStartLimiter(opts.maxRuns ?? 10, 600_000, now),
    lock: new KeyedLock(),
    log: silentLogger,
    config: { apiUrl: BASE, runWaitSeconds: 90 },
    now,
    sleep: async (ms: number, signal?: AbortSignal) => {
      if (signal?.aborted) throw signal.reason;
      t += ms;
      await Promise.resolve();
    },
    pollIntervalMs: 3_000,
  };
  return { deps, requests: fake.requests, advance: (ms: number) => (t += ms), now };
}

export const structured = <T = Record<string, unknown>>(r: object): T => (r as { structuredContent?: unknown }).structuredContent as T;
export const textOf = (r: { content: { text: string }[] }): string => r.content[0]?.text ?? '';
