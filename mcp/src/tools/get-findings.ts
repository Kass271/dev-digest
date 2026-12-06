import * as z from 'zod';
import type { RunSummaryDto } from '../api/schemas.js';
import { buildOutcome, safeAgentRef, type OutcomeRunInput, type Severity } from '../domain/mappers.js';
import { matchAgentFilter } from '../domain/resolve.js';
import { normalizeStatus, waitForRuns } from '../domain/wait.js';
import { errors } from '../errors.js';
import { execute, nextGetFindings, nextRunAgent, ok, type ToolDeps, type ToolResult } from './common.js';
import {
  REPO_RE,
  ReviewOutcomeSchema,
  agentFilterField,
  findingsWaitField,
  minSeverityField,
  prField,
  repoField,
  runIdField,
} from './schemas.js';

export interface GetFindingsArgs {
  repo: string;
  pr: number;
  run_id?: string | undefined;
  agent?: string | undefined;
  wait_seconds?: number | undefined;
  min_severity?: Severity | undefined;
}

/** Concise verdict + findings of finished runs: one run_id, or the latest run per agent. */
export const getFindings = {
  name: 'get_findings',
  config: {
    title: 'Get DevDigest review findings',
    description:
      'Get the verdict and findings of DevDigest review runs on a PR: one run_id, or the latest run per agent. Use it after run_agent_on_pr returned status=running, or to read past reviews. Can wait up to 60 s for a running run. Read-only, no cost.',
    inputSchema: z
      .object({
        repo: repoField,
        pr: prField,
        run_id: runIdField.optional(),
        agent: agentFilterField.optional(),
        wait_seconds: findingsWaitField,
        min_severity: minSeverityField,
      })
      .strict(),
    outputSchema: ReviewOutcomeSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  handler:
    (deps: ToolDeps) =>
    (args: GetFindingsArgs, signal?: AbortSignal): Promise<ToolResult> =>
      execute(deps, 'get_findings', { repo: args.repo, pr: args.pr, run_id: args.run_id }, async () => {
        const repo = await deps.resolver.resolveRepo(args.repo, signal);
        const repoName = REPO_RE.test(repo.full_name) ? repo.full_name : args.repo;
        const pr = await deps.resolver.resolvePr(repo, args.pr, { signal });

        let agentFilter: { id: string; name: string } | undefined;
        if (args.agent) agentFilter = matchAgentFilter(await deps.api.listAgents(signal), args.agent);

        const all = await deps.api.listRuns(pr.id, signal);
        const selected = selectRuns(all, args.run_id, agentFilter?.id);
        if (args.run_id && selected.length === 0) throw errors.runNotFound(args.run_id, repoName, args.pr);

        let runs: OutcomeRunInput[] = selected.map((row) => ({ run_id: row.run_id, state: normalizeStatus(row.status), row }));
        const waitSeconds = args.wait_seconds ?? 0;
        if (waitSeconds > 0 && runs.some((r) => r.state === 'running')) {
          const waited = await waitForRuns(
            deps.api,
            pr.id,
            runs.map((r) => r.run_id),
            {
              budgetMs: waitSeconds * 1000,
              signal,
              now: deps.now,
              ...(deps.sleep ? { sleep: deps.sleep } : {}),
              ...(deps.pollIntervalMs ? { intervalMs: deps.pollIntervalMs } : {}),
            },
          );
          runs = waited.runs.map((w) => ({ run_id: w.run_id, state: w.state, row: w.row }));
        }

        const reviews = runs.some((r) => r.state === 'done') ? await deps.api.listReviews(pr.id, signal) : [];
        const agentRef = agentFilter ? safeAgentRef(agentFilter) : undefined;
        const single = runs.length === 1 ? runs[0]?.run_id : undefined;

        return ok(
          buildOutcome({
            repo: repoName,
            pr: args.pr,
            prTitle: pr.title,
            runs,
            reviews,
            minSeverity: args.min_severity ?? 'SUGGESTION',
            nextWhenRunning: nextGetFindings({
              repo: repoName,
              pr: args.pr,
              ...(single ? { runId: single } : {}),
              ...(!single && agentRef ? { agent: agentRef } : {}),
            }),
            nextWhenNoRuns: nextRunAgent({ repo: repoName, pr: args.pr, ...(agentRef ? { agent: agentRef } : {}) }),
          }),
        );
      }),
};

/** `run_id` → that run; otherwise the newest run of each agent (the API lists newest first). */
export function selectRuns(rows: readonly RunSummaryDto[], runId?: string, agentId?: string): RunSummaryDto[] {
  if (runId) return rows.filter((r) => r.run_id === runId);
  const seen = new Set<string>();
  const out: RunSummaryDto[] = [];
  for (const r of rows) {
    if (agentId && r.agent_id !== agentId) continue;
    const key = r.agent_id ?? `name:${r.agent_name ?? r.run_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}
