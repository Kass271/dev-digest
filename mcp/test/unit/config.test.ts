import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/config.js';

describe('loadConfig', () => {
  it('uses the defaults when nothing is set', () => {
    expect(loadConfig({})).toEqual({ apiUrl: 'http://127.0.0.1:3001', runWaitSeconds: 90 });
  });

  it('treats empty strings (from .mcp.json expansion) as unset', () => {
    expect(loadConfig({ DEVDIGEST_API_URL: '', DEVDIGEST_MCP_RUN_WAIT_SECONDS: ' ' })).toEqual({
      apiUrl: 'http://127.0.0.1:3001',
      runWaitSeconds: 90,
    });
  });

  it.each(['http://localhost:3001', 'http://127.0.0.1:4001/', 'http://[::1]:3001'])('accepts loopback %s', (url) => {
    const { apiUrl } = loadConfig({ DEVDIGEST_API_URL: url });
    expect(apiUrl).toBe(new URL(url).origin);
    expect(apiUrl.endsWith('/')).toBe(false);
  });

  it.each([
    ['http://example.com:3001', /host must be 127\.0\.0\.1/],
    ['https://127.0.0.1:3001', /must use http:\/\//],
    ['http://127.0.0.1:3001/api', /bare origin/],
    ['http://user:pw@127.0.0.1:3001', /bare origin/],
    ['not a url', /not a URL/],
  ])('rejects %s', (url, message) => {
    expect(() => loadConfig({ DEVDIGEST_API_URL: url })).toThrow(ConfigError);
    expect(() => loadConfig({ DEVDIGEST_API_URL: url })).toThrow(message);
  });

  it('accepts wait seconds within 0..600', () => {
    expect(loadConfig({ DEVDIGEST_MCP_RUN_WAIT_SECONDS: '0' }).runWaitSeconds).toBe(0);
    expect(loadConfig({ DEVDIGEST_MCP_RUN_WAIT_SECONDS: '600' }).runWaitSeconds).toBe(600);
  });

  it.each(['601', '-1', '1.5', 'abc'])('rejects wait seconds %s', (value) => {
    expect(() => loadConfig({ DEVDIGEST_MCP_RUN_WAIT_SECONDS: value })).toThrow(/DEVDIGEST_MCP_RUN_WAIT_SECONDS/);
  });

  it('ignores every other env var', () => {
    expect(loadConfig({ DEVDIGEST_WEB_URL: 'http://evil.test', DEVDIGEST_MCP_POLL_MS: '1' })).toEqual({
      apiUrl: 'http://127.0.0.1:3001',
      runWaitSeconds: 90,
    });
  });
});
