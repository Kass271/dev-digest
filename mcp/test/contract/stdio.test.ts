import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Spawns the BUILT server (`dist/index.js`, from `npm run build` / `prepare`)
 * and speaks raw JSON-RPC on stdin (plan AC-10): every stdout line must be a
 * JSON-RPC 2.0 message; logs go to stderr. No DevDigest API is needed:
 * `tools/list` makes no API call.
 */

const ENTRY = fileURLToPath(new URL('../../dist/index.js', import.meta.url));

function runServer(messages: object[], env: Record<string, string>, waitForIds: number[]) {
  return new Promise<{ stdout: string[]; stderr: string; code: number | null }>((resolve, reject) => {
    const child = spawn(process.execPath, [ENTRY], {
      env: { PATH: process.env['PATH'] ?? '', ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timeout; stdout=${out} stderr=${err}`));
    }, 10_000);
    const done = () => {
      const lines = out.split('\n').filter((l) => l.length > 0);
      const ids = new Set(lines.map((l) => (JSON.parse(l) as { id?: number }).id));
      return waitForIds.every((id) => ids.has(id));
    };
    child.stdout.on('data', (d: Buffer) => {
      out += d.toString();
      try {
        if (waitForIds.length && done()) child.stdin.end();
      } catch {
        // a non-JSON line — keep collecting; the assertion below reports it
      }
    });
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ stdout: out.split('\n').filter((l) => l.length > 0), stderr: err, code });
    });
    for (const m of messages) child.stdin.write(`${JSON.stringify(m)}\n`);
    if (!waitForIds.length) child.stdin.end();
  });
}

describe('stdio entry (dist/index.js)', () => {
  beforeAll(() => {
    // Fail, never skip: these are the AC-10 stdout and loopback checks.
    if (!existsSync(ENTRY)) throw new Error('dist/index.js is missing: run `npm run build` (npm ci runs it via prepare)');
  });

  it('stdout carries only JSON-RPC; logs go to stderr', async () => {
    const { stdout, stderr } = await runServer(
      [
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'stdio-test', version: '0' } },
        },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      ],
      { DEVDIGEST_API_URL: 'http://127.0.0.1:9' },
      [1, 2],
    );
    expect(stdout.length).toBeGreaterThanOrEqual(2);
    for (const line of stdout) {
      const msg = JSON.parse(line) as { jsonrpc?: string };
      expect(msg.jsonrpc).toBe('2.0');
    }
    const list = stdout.map((l) => JSON.parse(l) as { id?: number; result?: { tools?: { name: string }[] } }).find((m) => m.id === 2);
    expect(list?.result?.tools?.map((t) => t.name)).toHaveLength(5);
    expect(stderr).toContain('"event":"started"');
  });

  it('bad config → exit 1, message on stderr, nothing on stdout', async () => {
    const { stdout, stderr, code } = await runServer([], { DEVDIGEST_API_URL: 'http://example.com:3001' }, []);
    expect(code).toBe(1);
    expect(stdout).toEqual([]);
    expect(stderr).toMatch(/invalid configuration — DEVDIGEST_API_URL: host must be 127\.0\.0\.1/);
  });
});
