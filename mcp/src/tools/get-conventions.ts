import * as z from 'zod';
import { toConventions } from '../domain/mappers.js';
import { execute, ok, type ToolDeps, type ToolResult } from './common.js';
import { ConventionsSchema, REPO_RE, repoField } from './schemas.js';

/**
 * Accepted conventions of one repo = that repo's part of the L02
 * `repo-conventions` skill. Only `GET /repos/:id/conventions`; never the paid
 * `POST /repos/:id/conventions/extract`.
 */
export const getConventions = {
  name: 'get_conventions',
  config: {
    title: 'Get repo conventions',
    description:
      "Get the accepted coding conventions of a repo (the rules behind DevDigest's repo-conventions skill), each with its evidence file. Read-only; never runs the paid extraction. An empty list means nobody has accepted conventions in the DevDigest UI yet.",
    inputSchema: z.object({ repo: repoField }).strict(),
    outputSchema: ConventionsSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  handler:
    (deps: ToolDeps) =>
    (args: { repo: string }, signal?: AbortSignal): Promise<ToolResult> =>
      execute(deps, 'get_conventions', { repo: args.repo }, async () => {
        const repo = await deps.resolver.resolveRepo(args.repo, signal);
        const rows = await deps.api.listConventions(repo.id, signal);
        return ok(toConventions(REPO_RE.test(repo.full_name) ? repo.full_name : args.repo, rows));
      }),
};
