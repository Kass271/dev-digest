/**
 * Domain constants (plan §3.4; not configurable). Pure values with no imports, so
 * domain/ never depends on the env-parsing composition module `config.ts`, which
 * re-exports them for the outer rings.
 */
export const POLL_INTERVAL_MS = 3_000;
export const MAX_RUN_STARTS = 10;
export const RUN_START_WINDOW_MS = 600_000;
/** A `running` row older than this is treated as stuck and never attached to. */
export const STALE_RUN_MS = 2_700_000; // 45 min — a real healthy run took 22.8 min
export const READ_CACHE_TTL_MS = 600_000;
export const MAX_FINDINGS = 50;
export const MAX_RESULT_CHARS = 24_000;
/** get_blast_radius pre-trim (before the char cap): symbols / downstream entries, and items per endpoint or cron list. */
export const MAX_BLAST_SYMBOLS = 200;
export const MAX_BLAST_LIST_ITEMS = 100;
/** Callers per downstream entry: matches the server's MAX_CALLERS_PER_SYMBOL (repo-intel). */
export const MAX_BLAST_CALLERS = 20;
