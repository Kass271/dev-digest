import { describe, expect, it } from 'vitest';
import { createLogger, redact } from '../../src/log.js';

const fixedNow = () => new Date('2026-12-06T00:00:00.000Z');

describe('logger', () => {
  it('writes one JSON line per event', () => {
    const lines: string[] = [];
    const log = createLogger((l) => lines.push(l), 'info', fixedNow);
    log.info('tool_call', { tool: 'list_agents', ms: 12, outcome: 'ok' });
    expect(lines).toHaveLength(1);
    expect(lines[0]?.endsWith('\n')).toBe(true);
    expect(JSON.parse(lines[0] ?? '')).toEqual({
      ts: '2026-12-06T00:00:00.000Z',
      level: 'info',
      event: 'tool_call',
      tool: 'list_agents',
      ms: 12,
      outcome: 'ok',
    });
  });

  it('drops events below the level', () => {
    const lines: string[] = [];
    const log = createLogger((l) => lines.push(l), 'info', fixedNow);
    log.debug('noise');
    log.warn('kept');
    expect(lines.map((l) => JSON.parse(l).event)).toEqual(['kept']);
  });

  it('redacts sensitive keys at any depth', () => {
    expect(
      redact({
        authorization: 'Bearer x',
        nested: { token: 't', api_key: 'k', apiKey: 'k2', password: 'p', ok: 1 },
        list: [{ secret: 's' }],
        cookie: 'c',
      }),
    ).toEqual({
      authorization: '[redacted]',
      nested: { token: '[redacted]', api_key: '[redacted]', apiKey: '[redacted]', password: '[redacted]', ok: 1 },
      list: [{ secret: '[redacted]' }],
      cookie: '[redacted]',
    });
  });

  it('defaults to stderr, never stdout', () => {
    const stdout = process.stdout.write;
    const stderr = process.stderr.write;
    const out: string[] = [];
    const err: string[] = [];
    process.stdout.write = ((s: string) => (out.push(s), true)) as typeof process.stdout.write;
    process.stderr.write = ((s: string) => (err.push(s), true)) as typeof process.stderr.write;
    try {
      createLogger().info('hello');
    } finally {
      process.stdout.write = stdout;
      process.stderr.write = stderr;
    }
    expect(out).toEqual([]);
    expect(err).toHaveLength(1);
  });
});
