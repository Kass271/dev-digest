import * as z from 'zod';
import { DEFAULT_RUN_WAIT_SECONDS, MAX_RUN_WAIT_SECONDS } from '../config.js';
import type { AgentSummary, ConventionsOutput, ReviewOutcome } from '../domain/mappers.js';

/**
 * Tool input fields — flat scalars only (plan NFR-1) — and output schemas.
 * Each field's error message names the next step: the SDK puts it verbatim
 * into its `Input validation error: …` result (mcp/Insights.md, U2).
 */

export const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

export const repoField = z
  .string()
  .regex(REPO_RE, 'use "owner/name" of a repo imported in DevDigest, e.g. "acme/payments-api"')
  .describe('GitHub repo as "owner/name", already imported in DevDigest');

export const prField = z
  .number()
  .int('use the PR number, e.g. 42')
  .min(1, 'use the PR number, e.g. 42')
  .max(1_000_000, 'use the PR number, e.g. 42')
  .describe('GitHub pull request number');

export const runAgentField = z
  .string()
  .min(1, 'use a name or id from list_agents, or "all"')
  .max(100, 'use a name or id from list_agents, or "all"')
  .describe('Agent name or id from list_agents, or "all"; never substitute a similar agent the user did not ask for');

export const agentFilterField = z
  .string()
  .min(1, 'use a name or id from list_agents')
  .max(100, 'use a name or id from list_agents')
  .describe('Only runs of this agent (name or id from list_agents)');

export const runIdField = z
  .guid('use a run_id returned by run_agent_on_pr or get_findings')
  .describe('A run_id returned by run_agent_on_pr or get_findings');

export const runWaitField = z
  .number()
  .int(`use whole seconds 0-${MAX_RUN_WAIT_SECONDS}`)
  .min(0, `use whole seconds 0-${MAX_RUN_WAIT_SECONDS}`)
  .max(MAX_RUN_WAIT_SECONDS, `use whole seconds 0-${MAX_RUN_WAIT_SECONDS}`)
  .describe(`Seconds to wait for results (default ${DEFAULT_RUN_WAIT_SECONDS}, max ${MAX_RUN_WAIT_SECONDS})`);

export const findingsWaitField = z
  .number()
  .int('use whole seconds 0-60')
  .min(0, 'use whole seconds 0-60')
  .max(60, 'use whole seconds 0-60')
  .default(0)
  .describe('Seconds to wait if a run is still running (0-60)');

export const minSeverityField = z
  .enum(['CRITICAL', 'WARNING', 'SUGGESTION'])
  .default('SUGGESTION')
  .describe('Lowest severity to return; SUGGESTION = all');

// ---- outputs ----------------------------------------------------------------------
// Plain z.number() (not .int()): `.int()` adds ±9007199254740991 bounds to every field of the
// advertised JSON schema, which cost ~1.2k chars of tools/list for no information (plan §7.2).

const RunState = z.enum(['running', 'done', 'failed', 'cancelled']);
const Severity = z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']);

export const ReviewOutcomeSchema = z.object({
  status: z.enum(['done', 'running', 'partial', 'failed', 'cancelled', 'no_runs']),
  repo: z.string(),
  pr: z.number(),
  pr_title: z.string(),
  verdict: z.string().nullable(),
  score: z.number().nullable(),
  runs: z.array(
    z.object({
      run_id: z.string(),
      agent: z.string(),
      status: RunState,
      verdict: z.string().nullable(),
      score: z.number().nullable(),
      findings_count: z.number().nullable(),
      failure_reason: z.string().nullable(),
    }),
  ),
  findings: z.array(
    z.object({
      agent: z.string(),
      severity: Severity,
      category: z.string(),
      title: z.string(),
      file: z.string(),
      start_line: z.number(),
      end_line: z.number(),
      rationale: z.string(),
      confidence: z.number(),
    }),
  ),
  findings_total: z.number(),
  findings_returned: z.number(),
  truncated: z.boolean(),
  next: z.string().nullable(),
  notices: z.array(z.string()),
  note: z.string(),
});

export const RunOutcomeSchema = ReviewOutcomeSchema.extend({
  started: z.number(),
  attached: z.number(),
});

export const AgentListSchema = z.object({
  agents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      provider: z.string(),
      model: z.string(),
      enabled: z.boolean(),
    }),
  ),
  count: z.number(),
  truncated: z.boolean(),
  hint: z.string(),
});

export const ConventionsSchema = z.object({
  repo: z.string(),
  skill_name: z.literal('repo-conventions'),
  accepted_count: z.number(),
  conventions: z.array(z.object({ rule: z.string(), evidence_path: z.string(), confidence: z.number() })),
  truncated: z.boolean(),
  hint: z.string(),
});

// Compile-time guard: the domain types and the advertised schemas must agree.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const _schemaTypeChecks: [
  Same<z.infer<typeof ReviewOutcomeSchema>, ReviewOutcome>,
  Same<z.infer<typeof AgentListSchema>['agents'][number], AgentSummary>,
  Same<z.infer<typeof ConventionsSchema>, ConventionsOutput>,
] = [true, true, true];
