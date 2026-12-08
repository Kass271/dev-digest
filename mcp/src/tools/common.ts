// Outer ring: translating the HTTP adapter's errors into the MCP error catalog happens here.
import { ApiError, toToolError } from '../api/client.js';
import type { Config } from '../config.js';
import type { RunStartLimiter } from '../domain/limiter.js';
import type { KeyedLock } from '../domain/pr-lock.js';
import type { ReviewApiPort } from '../domain/ports.js';
import type { Resolver } from '../domain/resolve.js';
import { ToolError, toErrorResult, type ErrorResult } from '../errors.js';
import type { Logger } from '../log.js';

/** Everything a tool handler needs; built once in `server.ts`, faked in tests. */
export interface ToolDeps {
  api: ReviewApiPort;
  resolver: Resolver;
  limiter: RunStartLimiter;
  lock: KeyedLock;
  log: Logger;
  config: Config;
  now: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  pollIntervalMs?: number;
}

export interface OkResult {
  [key: string]: unknown;
  content: [{ type: 'text'; text: string }];
  structuredContent: Record<string, unknown>;
}

export type ToolResult = OkResult | ErrorResult;

/** Structured result plus the same JSON as text for clients without structuredContent. */
export function ok(data: object): OkResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data as Record<string, unknown> };
}

/**
 * Runs a handler body and NEVER throws: the SDK would turn a thrown error's raw
 * message into the tool result (`mcp-oHn3ureC.mjs:1615`). API failures map to
 * the catalog; unknown errors become a generic `api_error`. Logs one line.
 */
export async function execute(
  deps: ToolDeps,
  tool: string,
  fields: Record<string, unknown>,
  body: () => Promise<OkResult>,
): Promise<ToolResult> {
  const started = deps.now();
  try {
    const result = await body();
    deps.log.info('tool_call', { tool, ...fields, outcome: 'ok', ms: deps.now() - started });
    return result;
  } catch (err) {
    const toolError =
      err instanceof ToolError ? err : err instanceof ApiError ? toToolError(err, deps.config.apiUrl) : undefined;
    deps.log.warn('tool_call', {
      tool,
      ...fields,
      outcome: toolError?.code ?? 'internal',
      ...(err instanceof ApiError ? { status: err.status, step: err.step } : {}),
      ...(toolError ? {} : { error: err instanceof Error ? err.name : typeof err }),
      ms: deps.now() - started,
    });
    return toErrorResult(toolError ?? err);
  }
}

// ---- `next` call builders: only validated scalars, never free text --------------

const q = (s: string) => JSON.stringify(s);

export function nextGetFindings(a: { repo: string; pr: number; runId?: string; agent?: string }): string {
  const parts = [`repo=${q(a.repo)}`, `pr=${a.pr}`];
  if (a.runId) parts.push(`run_id=${q(a.runId)}`);
  if (a.agent) parts.push(`agent=${q(a.agent)}`);
  parts.push('wait_seconds=60');
  return `get_findings(${parts.join(', ')})`;
}

export function nextRunAgent(a: { repo: string; pr: number; agent?: string }): string {
  return `run_agent_on_pr(repo=${q(a.repo)}, pr=${a.pr}, agent=${a.agent ? q(a.agent) : '<name from list_agents>'})`;
}
