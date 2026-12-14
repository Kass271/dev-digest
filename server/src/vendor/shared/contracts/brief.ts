import { z } from 'zod';
import { Provider } from './knowledge.js';

/**
 * PR Brief building blocks: Intent, Blast radius, Risks, PR History,
 * Smart Diff. Composed into PrBrief.
 */

// ---- Intent ----
export const Intent = z.object({
  intent: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
});
export type Intent = z.infer<typeof Intent>;

// ---- Blast radius ----
export const ChangedSymbol = z.object({
  name: z.string(),
  file: z.string(),
  kind: z.string(),
});
export type ChangedSymbol = z.infer<typeof ChangedSymbol>;

export const BlastCaller = z.object({
  name: z.string(),
  file: z.string(),
  line: z.number().int(),
});
export type BlastCaller = z.infer<typeof BlastCaller>;

export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
});
export type BlastRadius = z.infer<typeof BlastRadius>;

// ---- Risks ----
export const RiskSeverity = z.enum(['high', 'medium', 'low']);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const Risk = z.object({
  kind: z.string(),
  title: z.string(),
  explanation: z.string(),
  severity: RiskSeverity,
  file_refs: z.array(z.string()),
});
export type Risk = z.infer<typeof Risk>;

export const Risks = z.object({
  risks: z.array(Risk),
});
export type Risks = z.infer<typeof Risks>;

// ---- PR History ----
export const PrHistoryItem = z.object({
  pr_number: z.number().int(),
  title: z.string(),
  merged_at: z.string(),
  author: z.string(),
  files_overlap: z.array(z.string()),
  notes: z.string(),
});
export type PrHistoryItem = z.infer<typeof PrHistoryItem>;

export const PrHistory = z.object({
  history: z.array(PrHistoryItem),
});
export type PrHistory = z.infer<typeof PrHistory>;

// ---- Smart Diff ----
/**
 * File role in a smart diff. Order = reviewer reading order; consumers use
 * `.options` for ordering.
 * core: the substance of the change; wiring: hooks core into the app;
 * tests: tests and fixtures; config: build/CI/schema/tooling settings;
 * boilerplate: generated code, docs, lockfiles, vendored UI.
 */
export const SmartDiffRole = z.enum(['core', 'wiring', 'tests', 'config', 'boilerplate']);
export type SmartDiffRole = z.infer<typeof SmartDiffRole>;

export const SmartDiffFile = z.object({
  path: z.string(),
  pseudocode_summary: z.string().nullish(),
  additions: z.number().int(),
  deletions: z.number().int(),
  finding_lines: z.array(z.number().int()),
});
export type SmartDiffFile = z.infer<typeof SmartDiffFile>;

export const SmartDiffGroup = z.object({
  role: SmartDiffRole,
  files: z.array(SmartDiffFile),
});
export type SmartDiffGroup = z.infer<typeof SmartDiffGroup>;

export const ProposedSplit = z.object({
  name: z.string(),
  files: z.array(z.string()),
});
export type ProposedSplit = z.infer<typeof ProposedSplit>;

export const SmartDiff = z.object({
  groups: z.array(SmartDiffGroup),
  split_suggestion: z.object({
    too_big: z.boolean(),
    total_lines: z.number().int(),
    proposed_splits: z.array(ProposedSplit),
  }),
});
export type SmartDiff = z.infer<typeof SmartDiff>;

// ---- Composed PR Brief (pr_brief.json) ----
// Spec docs/specs/2026-12-14-pr-why-risk-brief.md §9.1, §9.3.

export const BRIEF_LIMITS = {
  /** System + user messages together. */
  INPUT_MAX_TOKENS: 8_000,
  /** Per-section caps; they sum to INPUT_MAX_TOKENS. */
  SECTION_TOKENS: {
    system: 900,
    pr: 1_200,
    issue: 600,
    intent: 500,
    blast: 1_200,
    diff: 1_600,
    specs: 2_000,
  },
  SPEC_MIN_TOKENS: 300,
  OUTPUT_MAX_TOKENS: 3_000,
  LLM_TIMEOUT_MS: 120_000,
  GENERATING_GRACE_MS: 30_000,
  /** Generate requests per client (IP address) per minute. */
  GENERATE_RATE_LIMIT: 5,
  SUMMARY_MAX_CHARS: 600,
  RISKS_MAX: 8,
  FILE_REFS_MAX: 3,
  RISK_TITLE_MAX_CHARS: 80,
  RISK_EXPLANATION_MAX_CHARS: 600,
  FOCUS_MAX: 8,
  FOCUS_REASON_MAX_CHARS: 200,
  /** Longest file path of a review focus item (§9.1). */
  PATH_MAX_CHARS: 1_024,
  POLL_MS: 2_000,
  NAV_MESSAGE_MS: 2_600,
} as const;

const count = z.number().int().min(0);

export const ReviewFocusItem = z.object({
  file: z.string().min(1).max(BRIEF_LIMITS.PATH_MAX_CHARS),
  line: z.number().int().min(1),
  reason: z.string().min(1).max(BRIEF_LIMITS.FOCUS_REASON_MAX_CHARS),
});
export type ReviewFocusItem = z.infer<typeof ReviewFocusItem>;

export const BriefInputKind = z.enum(['intent', 'blast', 'description', 'linked_issue', 'specs']);
export type BriefInputKind = z.infer<typeof BriefInputKind>;

export const BriefSpecUse = z.object({
  path: z.string(),
  status: z.enum(['sent', 'truncated', 'skipped']),
  /** Tokens sent; 0 when skipped. */
  tokens: count,
});
export type BriefSpecUse = z.infer<typeof BriefSpecUse>;

export const BriefInputs = z.object({
  /** Server count of the whole input. */
  input_tokens: count,
  files_total: count,
  files_stored: count,
  files_listed: count,
  linked_issue: z.number().int().nullable(),
  specs: z.array(BriefSpecUse),
  dropped: z.object({ risks: count, review_focus: count, file_refs: count }),
});
export type BriefInputs = z.infer<typeof BriefInputs>;

/** A `Risk` as stored in a brief: at least one file ref, bounded. */
const BriefRisk = Risk.extend({
  file_refs: z.array(z.string()).min(1).max(BRIEF_LIMITS.FILE_REFS_MAX),
});

export const PrBrief = z.object({
  /** Snapshot at generation time; null when it was not available. */
  intent: Intent.nullable(),
  /** Snapshot at generation time; null when it was not available. */
  blast: BlastRadius.nullable(),
  risks: z.object({ risks: z.array(BriefRisk).max(BRIEF_LIMITS.RISKS_MAX) }),
  history: PrHistory,
  summary: z.string().min(1).max(BRIEF_LIMITS.SUMMARY_MAX_CHARS),
  review_focus: z.array(ReviewFocusItem).max(BRIEF_LIMITS.FOCUS_MAX),
  head_sha: z.string(),
  /** ISO 8601. */
  generated_at: z.string(),
  provider: Provider,
  model: z.string(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().min(0).nullable(),
  missing_inputs: z.array(BriefInputKind),
  inputs: BriefInputs,
});
export type PrBrief = z.infer<typeof PrBrief>;

export const PrBriefResponse = z.object({
  brief: PrBrief.nullable(),
  stale: z.boolean(),
  generating: z.boolean(),
});
export type PrBriefResponse = z.infer<typeof PrBriefResponse>;
