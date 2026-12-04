/** Conventions extraction limits. */

/** Ranked files offered to the model in step 1 (file selection). */
export const SAMPLE_FILES = 40;
/** Files the model may pick to read in step 2. */
export const MAX_SELECTED_FILES = 8;
/** Per-file cap on the content sent to the model (chars). */
export const MAX_FILE_CHARS = 6_000;
/** Max candidates kept from one extraction. */
export const MAX_CANDIDATES = 8;
/** The single workspace skill built from all accepted conventions. */
export const CONVENTIONS_SKILL_NAME = 'repo-conventions';
