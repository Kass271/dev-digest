import * as z from 'zod';

/**
 * Minimal read models of the DevDigest REST API — ONLY the fields the MCP uses.
 * `z.object` strips unknown keys, so this file is the field allowlist: e.g.
 * `system_prompt` / `output_schema` of an agent and `error` of a run never
 * enter the process model (plan S-3, S-7). This is deliberately NOT a copy of
 * `@devdigest/shared` (no third drifting copy, plan §3.1). Each schema names
 * the source contract it mirrors; keep them in step when that contract changes.
 */

// source: server/src/vendor/shared/contracts/knowledge.ts:234-251 (Agent)
export const AgentDto = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullish(),
  provider: z.string(),
  model: z.string(),
  enabled: z.boolean(),
});
export type AgentDto = z.infer<typeof AgentDto>;

// source: server/src/vendor/shared/contracts/platform.ts:142-152 (Repo)
export const RepoDto = z.object({
  id: z.string(),
  full_name: z.string(),
});
export type RepoDto = z.infer<typeof RepoDto>;

// source: server/src/vendor/shared/contracts/platform.ts:181-207 (PrMeta; `id` is nullish there,
// but every persisted row the list route returns has one — required here)
export const PrMetaDto = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  status: z.string(),
  head_sha: z.string(),
});
export type PrMetaDto = z.infer<typeof PrMetaDto>;

// source: server/src/modules/reviews/service.ts:103-138 (runReview result) via reviews/routes.ts:27-46
export const StartedRunDto = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
});
export const StartRunResponse = z.object({
  runs: z.array(StartedRunDto),
});
export type StartRunResponse = z.infer<typeof StartRunResponse>;

// source: server/src/modules/reviews/repository/run.repo.ts:10-37 (activeRunsForPull)
export const ActiveRunDto = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  ran_at: z.string().nullable(),
});
export type ActiveRunDto = z.infer<typeof ActiveRunDto>;

// source: server/src/vendor/shared/contracts/trace.ts:113-134 (RunSummary) — `error` deliberately omitted
export const RunSummaryDto = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  status: z.string().nullable(),
  findings_count: z.number().int().nullable(),
  ran_at: z.string().nullable(),
  score: z.number().int().nullable(),
});
export type RunSummaryDto = z.infer<typeof RunSummaryDto>;

// source: server/src/vendor/shared/contracts/findings.ts:47-64 (Finding) + reviews/helpers.ts:12-16
export const FindingDto = z.object({
  severity: z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']),
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string(),
  confidence: z.number(),
  dismissed_at: z.string().nullish(),
});
export type FindingDto = z.infer<typeof FindingDto>;

// source: server/src/modules/reviews/helpers.ts:18-32 (ReviewDto)
export const ReviewDto = z.object({
  run_id: z.string().nullable(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullish(),
  kind: z.string(),
  verdict: z.string().nullable(),
  score: z.number().nullable(),
  findings: z.array(FindingDto),
});
export type ReviewDto = z.infer<typeof ReviewDto>;

// source: server/src/vendor/shared/contracts/knowledge.ts:186-193 (ConventionCandidate) — snippet omitted
export const ConventionDto = z.object({
  rule: z.string(),
  evidence_path: z.string(),
  confidence: z.number(),
  accepted: z.boolean(),
});
export type ConventionDto = z.infer<typeof ConventionDto>;

// source: server/src/vendor/shared/contracts/review-api.ts (BlastResponse) + brief.ts:16-44 (BlastRadius)
export const BlastDto = z.object({
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z.array(
    z.object({
      symbol: z.string(),
      callers: z.array(z.object({ name: z.string(), file: z.string(), line: z.number() })),
      endpoints_affected: z.array(z.string()),
      crons_affected: z.array(z.string()),
    }),
  ),
  impacted_endpoints: z.array(z.string()),
  degraded: z.boolean(),
  reason: z.string().nullable(),
  summary: z.string(),
});
export type BlastDto = z.infer<typeof BlastDto>;
