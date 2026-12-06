import * as z from 'zod';

/**
 * devdigest-mcp configuration. Exactly two env vars are read (plan NFR-9):
 * DEVDIGEST_API_URL and DEVDIGEST_MCP_RUN_WAIT_SECONDS. Everything else is a
 * named constant below. Only `src/index.ts` passes `process.env` in.
 */

// ---- constants (plan §3.4; not configurable) ---------------------------------
export const POLL_INTERVAL_MS = 3_000;
export const HTTP_TIMEOUT_MS = 15_000;
/** `GET /repos/:id/pulls` and `GET /pulls/:id` may sync with GitHub first. */
export const HTTP_SYNC_TIMEOUT_MS = 60_000;
export const MAX_RUN_STARTS = 10;
export const RUN_START_WINDOW_MS = 600_000;
/** A `running` row older than this is treated as stuck and never attached to. */
export const STALE_RUN_MS = 2_700_000; // 45 min — a real healthy run took 22.8 min
export const READ_CACHE_TTL_MS = 600_000;
export const MAX_FINDINGS = 50;
export const MAX_RESULT_CHARS = 24_000;
export const LOG_LEVEL = 'info' as const;

export const DEFAULT_API_URL = 'http://127.0.0.1:3001';
export const DEFAULT_RUN_WAIT_SECONDS = 90;
export const MAX_RUN_WAIT_SECONDS = 600;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Unset or empty → undefined, so `.default()` applies (`.mcp.json` may pass ""). */
const blankToUndefined = (v: unknown): unknown => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const ApiUrl = z
  .string()
  .transform((raw, ctx) => {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      ctx.addIssue({ code: 'custom', message: `not a URL: "${raw}"` });
      return z.NEVER;
    }
    if (url.protocol !== 'http:') {
      ctx.addIssue({ code: 'custom', message: `must use http:// (got ${url.protocol}); the API is local-only` });
      return z.NEVER;
    }
    if (!LOOPBACK_HOSTS.has(url.hostname)) {
      ctx.addIssue({
        code: 'custom',
        message: `host must be 127.0.0.1, localhost or [::1] (got ${url.hostname}); devdigest-mcp only talks to a local API`,
      });
      return z.NEVER;
    }
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
      ctx.addIssue({ code: 'custom', message: 'must be a bare origin such as http://127.0.0.1:3001' });
      return z.NEVER;
    }
    return url.origin;
  });

const EnvSchema = z.object({
  DEVDIGEST_API_URL: z.preprocess(blankToUndefined, ApiUrl.default(DEFAULT_API_URL)),
  DEVDIGEST_MCP_RUN_WAIT_SECONDS: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().min(0).max(MAX_RUN_WAIT_SECONDS).default(DEFAULT_RUN_WAIT_SECONDS),
  ),
});

export interface Config {
  /** Bare origin without a trailing slash, e.g. `http://127.0.0.1:3001`. */
  readonly apiUrl: string;
  readonly runWaitSeconds: number;
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = EnvSchema.safeParse({
    DEVDIGEST_API_URL: env['DEVDIGEST_API_URL'],
    DEVDIGEST_MCP_RUN_WAIT_SECONDS: env['DEVDIGEST_MCP_RUN_WAIT_SECONDS'],
  });
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new ConfigError(`devdigest-mcp: invalid configuration — ${detail}`);
  }
  return {
    apiUrl: parsed.data.DEVDIGEST_API_URL,
    runWaitSeconds: parsed.data.DEVDIGEST_MCP_RUN_WAIT_SECONDS,
  };
}
