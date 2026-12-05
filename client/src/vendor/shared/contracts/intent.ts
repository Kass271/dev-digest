import { z } from 'zod';
import { Intent } from './brief.js';

/**
 * Intent Layer contracts (server/Specs/intent-layer.md). `Intent` (brief.ts) stays
 * unchanged; `PrIntentRecord` extends it with the persisted metadata.
 */

export const IntentType = z.enum([
  'feature',
  'bugfix',
  'refactor',
  'chore',
  'docs',
  'test',
  'perf',
  'security',
  'unknown',
]);
export type IntentType = z.infer<typeof IntentType>;

/** Evidence tier of one claim. Confidence is computed in code from these. */
export const EvidenceTier = z.enum(['direct', 'linked_doc', 'inferred', 'none']);
export type EvidenceTier = z.infer<typeof EvidenceTier>;

export const ConfidenceLevel = z.enum(['high', 'medium', 'low', 'none']);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevel>;

export const IntentEvidence = z.object({
  claim: z.string(),
  tier: EvidenceTier,
  source_ref: z.string(),
});
export type IntentEvidence = z.infer<typeof IntentEvidence>;

export const IntentSource = z.object({
  id: z.string(),
  kind: z.enum(['pr_title', 'pr_description', 'issue', 'doc', 'branch', 'commits', 'files']),
  ref: z.string(),
  tier: EvidenceTier,
  chars: z.number().int(),
  truncated: z.boolean(),
});
export type IntentSource = z.infer<typeof IntentSource>;

export const UnresolvedRef = z.object({
  kind: z.enum([
    'external_url',
    'ticket_key',
    'cross_repo',
    'issue_unavailable',
    'doc_unavailable',
    'doc_too_large',
    'over_limit',
  ]),
  ref: z.string(),
});
export type UnresolvedRef = z.infer<typeof UnresolvedRef>;

/**
 * LLM-facing schema (structured output): enums only, every field required,
 * no min/max/length. Ranges and sizes are enforced in code after parsing.
 */
export const IntentDerivation = z.object({
  summary: z.string(),
  type: IntentType,
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
  acceptance: z.array(z.string()),
  evidence: z.array(IntentEvidence),
});
export type IntentDerivation = z.infer<typeof IntentDerivation>;

/** Intent persisted for a PR (the Intent plus the metadata of how it was derived). */
export const PrIntentRecord = Intent.extend({
  pr_id: z.string(),
  type: IntentType,
  acceptance: z.array(z.string()),
  evidence: z.array(IntentEvidence),
  sources: z.array(IntentSource),
  unresolved_refs: z.array(UnresolvedRef),
  confidence: z.number().min(0).max(1),
  confidence_level: ConfidenceLevel,
  head_sha: z.string().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nonnegative().nullable(),
  derived_at: z.string(),
});
export type PrIntentRecord = z.infer<typeof PrIntentRecord>;

/** `GET/POST /pulls/:id/intent` response. `stale` = stored head_sha differs from the PR head. */
export const PrIntentResponse = z.object({
  intent: PrIntentRecord.nullable(),
  stale: z.boolean(),
  /** True when the record was served from storage (no derivation ran for this response). */
  cached: z.boolean(),
});
export type PrIntentResponse = z.infer<typeof PrIntentResponse>;

export const IntentDeriveRequest = z.object({
  force: z.boolean().optional(),
});
export type IntentDeriveRequest = z.infer<typeof IntentDeriveRequest>;

/** Snapshot stored in the run trace (evidence omitted to keep the trace small). */
export const IntentTraceSnapshot = z.object({
  status: z.enum(['derived', 'cached', 'failed', 'skipped']),
  reason: z.string().nullish(),
  record: PrIntentRecord.omit({ evidence: true }).nullish(),
});
export type IntentTraceSnapshot = z.infer<typeof IntentTraceSnapshot>;
