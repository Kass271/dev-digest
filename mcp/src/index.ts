#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { ConfigError, loadConfig } from './config.js';
import { createLogger } from './log.js';
import { SERVER_VERSION, createServer } from './server.js';

/**
 * stdio entry. stdout carries ONLY the MCP protocol; everything else goes to
 * stderr (plan NFR-3). The only place that reads `process.env`.
 */
async function main(): Promise<void> {
  const log = createLogger();
  let config;
  try {
    config = loadConfig(process.env);
  } catch (err) {
    process.stderr.write(`${err instanceof ConfigError ? err.message : 'devdigest-mcp: failed to start'}\n`);
    process.exit(1);
  }

  const { server } = createServer({ config, log });
  const transport = new StdioServerTransport();

  const shutdown = async (signal: string) => {
    log.info('shutdown', { signal });
    await server.close().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.stdin.on('end', () => void shutdown('stdin-end'));

  await server.connect(transport);
  log.info('started', { version: SERVER_VERSION, api: config.apiUrl, run_wait_seconds: config.runWaitSeconds });
}

main().catch((err: unknown) => {
  process.stderr.write(`devdigest-mcp: fatal ${err instanceof Error ? err.name : 'error'}\n`);
  process.exit(1);
});
