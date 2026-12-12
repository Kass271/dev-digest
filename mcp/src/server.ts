import { McpServer } from '@modelcontextprotocol/server';
import { DevDigestApi, type FetchLike } from './api/client.js';
import type { Config } from './config.js';
import { RunStartLimiter } from './domain/limiter.js';
import { KeyedLock } from './domain/pr-lock.js';
import { Resolver } from './domain/resolve.js';
import { INSTRUCTIONS } from './instructions.js';
import { createLogger, type Logger } from './log.js';
import type { ToolDeps } from './tools/common.js';
import { registerTools } from './tools/registry.js';

export const SERVER_NAME = 'devdigest';
export const SERVER_VERSION = '0.1.0';

export interface CreateServerOptions {
  config: Config;
  fetch?: FetchLike;
  log?: Logger;
  /** Test seams: override any dependency (clock, sleep, limiter, …). */
  overrides?: Partial<ToolDeps>;
}

/** Builds the MCP server with its five tools. Used by `index.ts` and the contract tests. */
export function createServer(opts: CreateServerOptions): { server: McpServer; deps: ToolDeps } {
  const api = new DevDigestApi({ baseUrl: opts.config.apiUrl, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
  const deps: ToolDeps = {
    api,
    resolver: new Resolver(api),
    limiter: new RunStartLimiter(),
    lock: new KeyedLock(),
    log: opts.log ?? createLogger(),
    config: opts.config,
    now: Date.now,
    ...opts.overrides,
  };
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: INSTRUCTIONS });
  registerTools(server, deps);
  return { server, deps };
}
