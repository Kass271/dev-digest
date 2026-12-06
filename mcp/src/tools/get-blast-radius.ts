import * as z from 'zod';
import { errors } from '../errors.js';
import { execute, type ToolDeps, type ToolResult } from './common.js';
import { prField, repoField } from './schemas.js';

/**
 * PLACEHOLDER (plan §5.6, homework). Registered so the tool set matches the
 * course's five tools, but it always returns `not_implemented` and makes no
 * API call. No `outputSchema`, so the error needs no structuredContent.
 *
 * Reserved future contract (nothing built):
 *   { repo, pr,
 *     changed_symbols: [{ file, name, kind }],
 *     callers: [{ file, symbol, via_symbol, line }],
 *     impacted_endpoints: [string],
 *     degraded: boolean, truncated: boolean }
 * — a flat projection of `BlastResult` (server/src/modules/repo-intel/types.ts:74-87),
 * close to `BlastRadius` (server/src/vendor/shared/contracts/brief.ts:39-43).
 * Future route: GET /pulls/:id/blast-radius → container.repoIntel.getBlastRadius(repoId, changedFiles),
 * with a workspace ownership check on the PR and a response schema.
 */
export const getBlastRadius = {
  name: 'get_blast_radius',
  config: {
    title: 'Get PR blast radius (not implemented yet)',
    description:
      "NOT IMPLEMENTED YET (planned next iteration): will return which symbols, callers and endpoints a PR's changes affect. It currently always returns an error. Do not retry; use run_agent_on_pr or get_findings instead.",
    inputSchema: z.object({ repo: repoField, pr: prField }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  handler:
    (deps: ToolDeps) =>
    (args: { repo: string; pr: number }): Promise<ToolResult> =>
      execute(deps, 'get_blast_radius', { repo: args.repo, pr: args.pr }, async () => {
        throw errors.notImplemented(args.repo, args.pr);
      }),
};
