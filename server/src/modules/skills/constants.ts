/** Skills module constants. Limits themselves live in `SKILL_LIMITS` (@devdigest/shared). */

/** First version number of a new skill. */
export const INITIAL_SKILL_VERSION = 1;

/** Version note written when an older version's body is restored. */
export const restoredNote = (version: number) => `Restored from v${version}`;

/** Postgres unique-violation SQLSTATE (skills_workspace_name_uq). */
export const PG_UNIQUE_VIOLATION = '23505';
