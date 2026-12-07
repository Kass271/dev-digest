import type { EvidenceTier } from '@devdigest/shared';

/** Bump to invalidate every cached intent (part of `input_hash`). */
export const INTENT_PROMPT_VERSION = 'intent-v1';

// ---- input caps (chars unless noted) ----
export const MAX_TITLE_CHARS = 300;
export const MAX_DESCRIPTION_CHARS = 8_000;
export const MAX_BRANCH_CHARS = 200;
export const MAX_COMMITS = 30;
export const MAX_COMMIT_LINE_CHARS = 200;
export const MAX_FILES = 200;
export const MAX_ISSUES = 3;
export const MAX_ISSUE_BODY_CHARS = 4_000;
export const MAX_DOCS = 3;
export const MAX_DOC_RAW_BYTES = 100_000;
export const MAX_DOC_CHARS = 12_000;
export const MAX_UNRESOLVED = 10;
export const MAX_REF_CHARS = 200;
/** Total classifier input budget; docs and issue bodies are trimmed to fit. */
export const MAX_TOTAL_INPUT_CHARS = 40_000;
/** Allowed doc extensions (lowercase, without the dot). */
export const DOC_EXTENSIONS = ['md', 'mdx', 'markdown', 'txt', 'rst', 'adoc'] as const;

// ---- model output clamps ----
export const MAX_LIST_ITEMS = 8;
export const MAX_ITEM_CHARS = 300;
export const MAX_SUMMARY_CHARS = 500;
export const MAX_EVIDENCE = 12;

// ---- confidence policy ----
export const TIER_WEIGHTS: Record<EvidenceTier, number> = {
  direct: 1.0,
  linked_doc: 0.8,
  inferred: 0.35,
  none: 0,
};
/** Tier rank, higher = stronger. Effective tier = the weaker of model tier and source tier. */
export const TIER_RANK: Record<EvidenceTier, number> = {
  direct: 3,
  linked_doc: 2,
  inferred: 1,
  none: 0,
};
export const CAP_NO_DESCRIPTION_NO_LINKED = 0.4;
export const CAP_SHORT_DESCRIPTION_NO_LINKED = 0.6;
export const SHORT_DESCRIPTION_CHARS = 40;
export const CAP_WEAK_SUMMARY = 0.3;
export const UNRESOLVED_PENALTY = 0.05;
export const UNRESOLVED_PENALTY_MAX = 0.15;
export const LEVEL_HIGH = 0.75;
export const LEVEL_MEDIUM = 0.45;

// ---- timing ----
export const INTENT_TIMEOUT_MS = 20_000;
export const INTENT_BUDGET_MS = 30_000;
