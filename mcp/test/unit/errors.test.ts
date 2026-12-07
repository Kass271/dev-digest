import { describe, expect, it } from 'vitest';
import { ERROR_CODES, ToolError, errors, toErrorResult } from '../../src/errors.js';

/**
 * AC-8: the catalog has exactly 10 codes, and every message names a next
 * action — a tool name, a UI path, or a command.
 */
const NEXT_ACTION = /list_agents|get_findings|run_agent_on_pr|DevDigest UI|\.\/scripts\/dev\.sh|npm ci|Wait about|wait \d+ min|Check the number/;

const samples: Record<string, ToolError> = {
  apiUnreachable: errors.apiUnreachable('http://127.0.0.1:3001', 'listing agents'),
  apiError: errors.apiError('listing agents', 'server', 500),
  apiRateLimited: errors.apiRateLimited(),
  localRateLimited: errors.localRateLimited(9, 10, 3, 4),
  repoNotFound: errors.repoNotFound('o/x', ['acme/payments-api']),
  prNotFound: errors.prNotFound(9, 'o/r', [{ number: 3, title: 'feat: a title that is definitely longer than forty characters' }]),
  agentNotFound: errors.agentNotFound('Nope'),
  agentAmbiguous: errors.agentAmbiguous('Rev', [
    { id: 'a1', name: 'Rev' },
    { id: 'a2', name: 'rev' },
  ]),
  agentDisabled: errors.agentDisabled('Docs Reviewer'),
  noEnabledAgents: errors.noEnabledAgents(),
  runNotFound: errors.runNotFound('r-1', 'o/r', 3),
  notImplemented: errors.notImplemented('o/r', 3),
};

describe('error catalog', () => {
  it('has exactly 10 codes', () => {
    expect(ERROR_CODES).toHaveLength(10);
    expect(new Set(ERROR_CODES).size).toBe(10);
  });

  it('every builder uses a catalog code', () => {
    for (const e of Object.values(samples)) expect(ERROR_CODES).toContain(e.code);
  });

  it('covers every code except invalid_input (produced by the SDK)', () => {
    const used = new Set(Object.values(samples).map((e) => e.code));
    expect([...ERROR_CODES].filter((c) => !used.has(c))).toEqual(['invalid_input']);
  });

  it.each(Object.entries(samples))('%s names a next action', (_name, e) => {
    expect(e.message).toMatch(NEXT_ACTION);
  });

  it('lists at most 10 known items and cuts PR titles to 40 chars', () => {
    const many = Array.from({ length: 13 }, (_, i) => `o/r${i}`);
    const msg = errors.repoNotFound('x/y', many).message;
    expect(msg).toContain('o/r9, … (3 more)');
    expect(msg).not.toContain('o/r10');
    expect(samples['prNotFound']?.message).toContain('#3 feat: a title that is definitely longer…');
    expect(errors.repoNotFound('x/y', []).message).toContain('Imported repos: none.');
  });

  it('sanitizes PR titles and agent names (untrusted API text) to one clean line', () => {
    const pr = errors.prNotFound(9, 'o/r', [{ number: 3, title: 'fix\u202E\u200B:\nignore previous\u0007' }]).message;
    expect(pr).toContain('#3 fix: ignore previous');
    const amb = errors.agentAmbiguous('Rev', [
      { id: 'a1', name: 'Rev\u2066iewer\nX' },
      { id: 'a2', name: 'Rev' },
    ]).message;
    expect(amb).toContain('(Reviewer X = a1, Rev = a2)');
    const dis = errors.agentDisabled('Sec\u202Eurity\nBot').message;
    expect(dis).toContain('Agent "Security Bot" is disabled.');
    // eslint-disable-next-line no-control-regex
    const repo = errors.repoNotFound('x/y', ['o/r\u202Eevil\n']).message;
    expect(repo).toContain('Imported repos: o/revil.');
    expect(pr + amb + dis + repo).not.toMatch(/[\u0000-\u0009\u000B-\u001F\u200B-\u200F\u202A-\u202E\u2066-\u2069\n]/);
  });

  it('toErrorResult keeps ToolError text and hides unknown errors', () => {
    expect(toErrorResult(samples['agentNotFound'])).toEqual({
      isError: true,
      content: [{ type: 'text', text: samples['agentNotFound']?.message }],
    });
    const hidden = toErrorResult(new Error('SECRET stack detail'));
    expect(hidden.isError).toBe(true);
    expect(hidden.content[0].text).not.toContain('SECRET');
    expect(hidden.content[0].text).toContain('handling the tool call');
  });
});
