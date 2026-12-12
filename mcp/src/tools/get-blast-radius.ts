import * as z from 'zod';
import { toBlast } from '../domain/mappers.js';
import { execute, ok, type ToolDeps, type ToolResult } from './common.js';
import { REPO_RE, prField, repoField } from './schemas.js';

/**
 * Blast radius of a PR: `GET /pulls/:id/blast` passed through (text-sanitised,
 * size-capped). Read-only, no LLM. No `outputSchema` on purpose: it would push
 * `tools/list` past its 10,000-char wire budget (mcp/Insights.md 2026-12-06).
 */
export const getBlastRadius = {
  name: 'get_blast_radius',
  config: {
    title: 'Get PR blast radius',
    description:
      "Get which callers and HTTP endpoints a PR's changed symbols reach, grouped per symbol, with counts in `summary`. Read-only, no LLM cost. If `degraded` is true the repo index is incomplete and callers may be missing.",
    inputSchema: z.object({ repo: repoField, pr: prField }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  handler:
    (deps: ToolDeps) =>
    (args: { repo: string; pr: number }, signal?: AbortSignal): Promise<ToolResult> =>
      execute(deps, 'get_blast_radius', { repo: args.repo, pr: args.pr }, async () => {
        const repo = await deps.resolver.resolveRepo(args.repo, signal);
        const repoName = REPO_RE.test(repo.full_name) ? repo.full_name : args.repo;
        const pr = await deps.resolver.resolvePr(repo, args.pr, { signal });
        return ok(toBlast(repoName, args.pr, await deps.api.getBlast(pr.id, signal)));
      }),
};
