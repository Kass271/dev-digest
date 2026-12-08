import { describe, it, expect, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockAuthProvider } from '../src/adapters/mocks.js';
import { NotFoundError } from '../src/platform/errors.js';

const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const PR_ID = '11111111-1111-4111-8111-111111111111';

const RESPONSE = {
  changed_symbols: [{ name: 'take', file: 'src/a.ts', kind: 'function' }],
  downstream: [
    {
      symbol: 'take',
      callers: [{ name: 'handle', file: 'src/b.ts', line: 7 }],
      endpoints_affected: ['POST /pay'],
      crons_affected: [],
    },
  ],
  impacted_endpoints: ['POST /pay'],
  degraded: false,
  reason: null,
  summary: '1 changed symbol, 1 caller in 1 file, 1 endpoint.',
};

async function appWith(forPull: ReturnType<typeof vi.fn>) {
  return buildApp({ config, overrides: { auth: new MockAuthProvider(), blast: { forPull } } });
}

describe('GET /pulls/:id/blast', () => {
  it('200 with the service response; called with workspace + id', async () => {
    const forPull = vi.fn().mockResolvedValue(RESPONSE);
    const app = await appWith(forPull);
    const res = await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/blast` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(RESPONSE);
    expect(forPull).toHaveBeenCalledWith('w1', PR_ID);
    await app.close();
  });

  it('strips fields the response schema does not declare', async () => {
    const forPull = vi.fn().mockResolvedValue({ ...RESPONSE, secret: 'x' });
    const app = await appWith(forPull);
    const res = await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/blast` });
    expect(res.json()).not.toHaveProperty('secret');
    await app.close();
  });

  it('404 when the service throws NotFoundError', async () => {
    const forPull = vi.fn().mockRejectedValue(new NotFoundError('Pull request not found'));
    const app = await appWith(forPull);
    const res = await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/blast` });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('422 validation_error on a non-uuid id', async () => {
    const forPull = vi.fn();
    const app = await appWith(forPull);
    const res = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/blast' });
    expect(res.statusCode).toBe(422);
    expect(JSON.stringify(res.json())).toContain('validation_error');
    expect(forPull).not.toHaveBeenCalled();
    await app.close();
  });
});
