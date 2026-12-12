import * as z from 'zod';
import type { ActiveRun, Agent, StartRunResult } from '../domain/model.js';
import { STALE_RUN_MS } from '../config.js';
import { buildOutcome, safeAgentRef, staleRunNotice, type Severity } from '../domain/mappers.js';
import { isRejectedError } from '../domain/ports.js';
import { resolveAgent } from '../domain/resolve.js';
import { waitForRuns } from '../domain/wait.js';
import { errors } from '../errors.js';
import { execute, nextGetFindings, nextRunAgent, ok, type ToolDeps, type ToolResult } from './common.js';
import {
  REPO_RE,
  RunOutcomeSchema,
  minSeverityField,
  prField,
  repoField,
  runAgentField,
  runWaitField,
} from './schemas.js';

export interface RunAgentArgs {
  repo: string;
  pr: number;
  agent: string;
  wait_seconds?: number | undefined;
  min_severity?: Severity | undefined;
}

interface Tracked {
  run_id: string;
  agentName: string;
}

/**
 * The ONLY write tool (plan §5.3): re-sync the PR list (head_sha), resolve the
 * agent, then under a per-PR lock attach to a fresh active run or start one,
 * wait within the budget, and return the concise verdict + findings — or
 * `status:"running"` with the exact `next` call. Never cancels a run.
 */
export const runAgentOnPr = {
  name: 'run_agent_on_pr',
  config: {
    title: 'Run a DevDigest review on a PR',
    description:
      'Run a DevDigest AI review on a GitHub PR and return the verdict and findings. Starts the run(s), waits up to wait_seconds (default 90), then returns results. If still running it returns status=running and a `next` get_findings call. Costs LLM tokens: call once per request, never in a loop.',
    inputSchema: z
      .object({
        repo: repoField,
        pr: prField,
        agent: runAgentField,
        wait_seconds: runWaitField.optional(),
        min_severity: minSeverityField,
      })
      .strict(),
    outputSchema: RunOutcomeSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  handler:
    (deps: ToolDeps) =>
    (args: RunAgentArgs, signal?: AbortSignal): Promise<ToolResult> =>
      execute(deps, 'run_agent_on_pr', { repo: args.repo, pr: args.pr, agent: args.agent }, async () => {
        const repo = await deps.resolver.resolveRepo(args.repo, signal);
        const repoName = REPO_RE.test(repo.full_name) ? repo.full_name : args.repo;
        // C-1: always re-list PRs on the write path — the only route that updates head_sha.
        const pr = await deps.resolver.resolvePr(repo, args.pr, { fresh: true, signal });
        const target = resolveAgent(await deps.api.listAgents(signal), args.agent);
        const targets: Agent[] = target.kind === 'one' ? [target.agent] : target.agents;

        const notices: string[] = [];
        let tracked: Tracked[] = [];
        let started = 0;
        let attached = 0;

        // C-3: check-active + POST are atomic per PR inside this process.
        await deps.lock.run(pr.id, async () => {
          const active = await deps.api.activeRuns(pr.id, signal);
          const now = deps.now();
          const fresh = new Map<string, ActiveRun>();
          for (const a of targets) {
            const runs = active.filter((r) => r.agent_id === a.id);
            const ok = runs.find((r) => r.ran_at !== null && now - Date.parse(r.ran_at) <= STALE_RUN_MS);
            if (ok) fresh.set(a.id, ok);
            else
              for (const r of runs) {
                // C-2: a run "running" for longer than the threshold looks stuck — never attach to it.
                const minutes = r.ran_at === null ? null : Math.round((now - Date.parse(r.ran_at)) / 60_000);
                notices.push(staleRunNotice(safeAgentRef(a), minutes));
              }
          }

          if (fresh.size === targets.length) {
            tracked = targets.map((a) => ({ run_id: (fresh.get(a.id) as ActiveRun).run_id, agentName: a.name }));
            attached = tracked.length;
            return;
          }

          const n = targets.length; // runs this call will start (C-3: count runs, not calls)
          // Reserve before the first await: the per-PR lock does not serialise other PRs.
          const reservation = deps.limiter.tryStart(n);
          if (reservation === null) {
            throw errors.localRateLimited(
              deps.limiter.count(),
              deps.limiter.max,
              n,
              Math.max(1, Math.ceil(deps.limiter.retryAfterMs(n) / 60_000)),
            );
          }

          let res: StartRunResult;
          let posted = false;
          try {
            try {
              await deps.api.warmPull(pr.id, signal); // refresh files/commits like opening the PR page
            } catch (err) {
              if (signal?.aborted) throw err;
              deps.log.warn('warm_pull_failed', { pr: args.pr, error: err instanceof Error ? err.name : 'unknown' });
            }
            posted = true;
            res = await deps.api.startReview(
              pr.id,
              target.kind === 'one' ? { agentId: target.agent.id } : { all: true },
              signal,
            );
          } catch (err) {
            // Keep the reservation when runs may have started (timeout, network error, 5xx):
            // release it only if no POST was sent or the API refused it.
            if (!posted || isRejectedError(err)) deps.limiter.release(n, reservation);
            throw err;
          }
          // Settle the reservation to the runs actually started.
          if (res.runs.length < n) deps.limiter.release(n - res.runs.length, reservation);
          else if (res.runs.length > n) deps.limiter.record(res.runs.length - n);
          started = res.runs.length;
          tracked = res.runs.map((r) => ({ run_id: r.run_id, agentName: r.agent_name ?? r.agent_id ?? 'unknown agent' }));
        });

        const budgetMs = (args.wait_seconds ?? deps.config.runWaitSeconds) * 1000;
        const waited =
          tracked.length === 0
            ? { runs: [], allTerminal: true }
            : await waitForRuns(
                deps.api,
                pr.id,
                tracked.map((t) => t.run_id),
                {
                  budgetMs,
                  signal,
                  now: deps.now,
                  ...(deps.sleep ? { sleep: deps.sleep } : {}),
                  ...(deps.pollIntervalMs ? { intervalMs: deps.pollIntervalMs } : {}),
                },
              );

        const reviews = waited.runs.some((r) => r.state === 'done') ? await deps.api.listReviews(pr.id, signal) : [];
        const single = tracked.length === 1 ? tracked[0]?.run_id : undefined;
        const agentRef = target.kind === 'one' ? safeAgentRef(target.agent) : 'all';

        const outcome = buildOutcome({
          repo: repoName,
          pr: args.pr,
          prTitle: pr.title,
          runs: waited.runs.map((w) => ({
            run_id: w.run_id,
            state: w.state,
            row: w.row,
            agentName: tracked.find((t) => t.run_id === w.run_id)?.agentName,
          })),
          reviews,
          minSeverity: args.min_severity ?? 'SUGGESTION',
          nextWhenRunning: nextGetFindings({ repo: repoName, pr: args.pr, ...(single ? { runId: single } : {}) }),
          nextWhenNoRuns: nextRunAgent({ repo: repoName, pr: args.pr, agent: agentRef }),
          notices,
        });
        return ok({ ...outcome, started, attached });
      }),
};
