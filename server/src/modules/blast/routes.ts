import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Blast module — which callers / endpoints a PR's changed symbols reach.
 *   GET /pulls/:id/blast → BlastResponse; 404 outside the workspace, 422 on a bad id
 * Computed per request from persisted pr_files + one repo-intel read (no LLM, no DB writes).
 */
export default async function blastRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: BlastResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return app.container.blast.forPull(workspaceId, req.params.id);
    },
  );
}
