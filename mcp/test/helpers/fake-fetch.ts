import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FetchLike } from '../../src/api/client.js';

const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url));

export function fixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(`${FIXTURES}${name}.json`, 'utf8')) as T;
}

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
}

type Handler = (req: RecordedRequest) => Response | Promise<Response>;

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * A tiny fake of the DevDigest API: routes are `"METHOD /path"` keys.
 * Unknown routes answer 404. Every request is recorded for assertions.
 */
export function fakeFetch(routes: Record<string, Handler>): { fetch: FetchLike; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = [];
  const impl: FetchLike = async (input, init) => {
    const url = new URL(input);
    const method = (init.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const req: RecordedRequest = {
      method,
      path: url.pathname,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      headers,
    };
    requests.push(req);
    if (init.signal?.aborted) throw init.signal.reason;
    const handler = routes[`${method} ${url.pathname}`];
    return handler ? handler(req) : json({ error: { code: 'not_found' } }, 404);
  };
  return { fetch: impl, requests };
}
