import { cut, sanitizeText } from './domain/text.js';

/**
 * The devdigest-mcp error catalog (plan §5.7): exactly 10 codes, each with a
 * message that names the next step ("errors lead forward"). No message ever
 * contains a server error text, stack, SQL fragment or header.
 *
 * `invalid_input` is produced by the MCP SDK itself (input-schema failure,
 * see mcp/Insights.md); the forward hint lives in each field's Zod message.
 */

export const ERROR_CODES = [
  'api_unreachable',
  'api_error',
  'rate_limited',
  'repo_not_found',
  'pr_not_found',
  'agent_not_found',
  'agent_disabled',
  'run_not_found',
  'invalid_input',
  'not_implemented',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class ToolError extends Error {
  override readonly name = 'ToolError';
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface ErrorResult {
  [key: string]: unknown;
  isError: true;
  content: [{ type: 'text'; text: string }];
}

/** Kinds of API failure that collapse into `api_error` (plan §5.7). */
export type ApiFailureKind = 'server' | 'rejected' | 'forbidden' | 'bad_shape' | 'internal';

const list = (items: readonly string[], max = 10): string =>
  items.length === 0 ? 'none' : items.slice(0, max).join(', ') + (items.length > max ? `, … (${items.length - max} more)` : '');

/** PR titles and agent names come from the API: untrusted text, kept to one clean line. */
const clean = (s: string): string => sanitizeText(s, { singleLine: true });

/** Message builders — the only place error texts are written. */
export const errors = {
  apiUnreachable: (url: string, step: string): ToolError =>
    new ToolError(
      'api_unreachable',
      `DevDigest API did not answer at ${url} (${step}). Start it with ./scripts/dev.sh from the repo root; ` +
        `if it was running, the dev watcher may have died (touch server/src/server.ts). Then retry once.`,
    ),

  apiError: (step: string, kind: ApiFailureKind, status?: number): ToolError =>
    new ToolError(
      'api_error',
      `DevDigest API could not complete "${step}" (${status !== undefined ? `HTTP ${status} / ` : ''}${kind}). ` +
        `Details are only in the API log. Retry once; if it fails again, check the API terminal or rebuild mcp/ (cd mcp && npm ci).`,
    ),

  apiRateLimited: (): ToolError =>
    new ToolError('rate_limited', 'DevDigest rate limit reached. Wait about 60 s and try again; do not retry in a loop.'),

  localRateLimited: (count: number, max: number, n: number, waitMinutes: number): ToolError =>
    new ToolError(
      'rate_limited',
      `devdigest-mcp already started ${count} review runs in the last 10 minutes (limit ${max}); this call would start ${n} more. ` +
        `Reviews cost LLM tokens: use get_findings to read existing runs, or wait ${waitMinutes} min.`,
    ),

  repoNotFound: (repo: string, known: readonly string[]): ToolError =>
    new ToolError(
      'repo_not_found',
      `Repository "${repo}" is not imported in DevDigest. Imported repos: ${list(known.map((k) => cut(clean(k), 100)))}. ` +
        `Import it in the DevDigest UI first; this tool does not import repos.`,
    ),

  prNotFound: (pr: number, repo: string, known: readonly { number: number; title: string }[]): ToolError =>
    new ToolError(
      'pr_not_found',
      `PR #${pr} was not found in ${repo}. DevDigest knows: ${list(known.map((p) => `#${p.number} ${cut(clean(p.title), 40)}`))}. ` +
        `Check the number; a brand-new PR appears after the repo's PR list syncs with GitHub.`,
    ),

  agentNotFound: (agent: string): ToolError =>
    new ToolError('agent_not_found', `Agent "${agent}" not found. Call list_agents for valid names/ids, or pass agent="all".`),

  agentAmbiguous: (agent: string, matches: readonly { id: string; name: string }[]): ToolError =>
    new ToolError(
      'agent_not_found',
      `Agent name "${agent}" matches ${matches.length} agents (${matches.map((m) => `${clean(m.name)} = ${m.id}`).join(', ')}). ` +
        `Pass the id from list_agents.`,
    ),

  agentDisabled: (name: string): ToolError =>
    new ToolError(
      'agent_disabled',
      `Agent "${cut(clean(name), 100)}" is disabled. Enable it in DevDigest UI → Agents, or choose an enabled agent from list_agents.`,
    ),

  noEnabledAgents: (): ToolError =>
    new ToolError(
      'agent_disabled',
      'No enabled agents in DevDigest. Enable or create one in the UI → Agents, then call list_agents.',
    ),

  runNotFound: (runId: string, repo: string, pr: number): ToolError =>
    new ToolError(
      'run_not_found',
      `Run ${runId} is not a run of ${repo}#${pr}. Call get_findings without run_id to get the latest run per agent.`,
    ),

  notImplemented: (repo: string, pr: number): ToolError =>
    new ToolError(
      'not_implemented',
      `get_blast_radius is not implemented yet (homework / next iteration). ` +
        `Use run_agent_on_pr or get_findings for a review of PR #${pr} in ${repo}.`,
    ),
} as const;

/** Any thrown value → an MCP error result. Unknown errors never leak their text. */
export function toErrorResult(err: unknown): ErrorResult {
  const text =
    err instanceof ToolError ? err.message : errors.apiError('handling the tool call', 'internal').message;
  return { isError: true, content: [{ type: 'text', text }] };
}
