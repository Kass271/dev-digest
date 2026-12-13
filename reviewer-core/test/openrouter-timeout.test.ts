import { describe, it, expect, afterEach } from 'vitest';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import { OpenRouterProvider } from '../src/index.js';

let server: Server | undefined;

/** A local stand-in for the API; `handle` gets the 1-based request number. */
async function fakeApi(handle: (n: number, res: ServerResponse) => void) {
  const calls = { count: 0 };
  server = createServer((req, res) => {
    req.resume();
    handle(++calls.count, res);
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const provider = new OpenRouterProvider('key', { baseURL: `http://127.0.0.1:${port}` });
  return { provider, calls };
}

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise((done) => server?.close(done));
});

const request = {
  model: 'm',
  schema: z.object({ ok: z.boolean() }),
  schemaName: 'Ok',
  messages: [{ role: 'user' as const, content: 'hi' }],
};

describe('OpenRouterProvider timeoutMs', () => {
  it('aborts a hanging request without retrying it', async () => {
    const { provider, calls } = await fakeApi(() => {});
    await expect(provider.completeStructured({ ...request, timeoutMs: 200 })).rejects.toThrow(
      /abort|time(d)? ?out/i,
    );
    await new Promise((done) => setTimeout(done, 100));
    expect(calls.count).toBe(1);
  });

  it('does not wait out a retry-after sleep past the deadline', async () => {
    const { provider, calls } = await fakeApi((_n, res) => {
      res.writeHead(429, { 'retry-after': '30' }).end();
    });
    const started = Date.now();
    await expect(provider.completeStructured({ ...request, timeoutMs: 200 })).rejects.toThrow(
      /abort|time(d)? ?out/i,
    );
    expect(Date.now() - started).toBeLessThan(2000);
    expect(calls.count).toBe(1);
  });

  it('keeps the transport retries when timeoutMs is unset', async () => {
    const { provider, calls } = await fakeApi((n, res) => {
      if (n === 1) {
        res.writeHead(500, { 'retry-after-ms': '1' }).end();
        return;
      }
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }));
    });
    await expect(provider.completeStructured(request)).resolves.toMatchObject({
      data: { ok: true },
    });
    expect(calls.count).toBe(2);
  });
});

describe('OpenRouterProvider reasoning', () => {
  async function sentBody(extra: { reasoning?: 'off' }) {
    let raw = '';
    server = createServer((req, res) => {
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }));
      });
    });
    await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    const provider = new OpenRouterProvider('key', { baseURL: `http://127.0.0.1:${port}` });
    await provider.completeStructured({ ...request, ...extra });
    return JSON.parse(raw) as Record<string, unknown>;
  }

  it('turns reasoning off only when asked', async () => {
    expect((await sentBody({ reasoning: 'off' })).reasoning).toEqual({ enabled: false });
    server!.closeAllConnections();
    await new Promise((done) => server!.close(done));
    expect(await sentBody({})).not.toHaveProperty('reasoning');
  });
});
