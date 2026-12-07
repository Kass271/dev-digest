import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { SmartDiffResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Smart-diff module — role-grouped files of a PR + split suggestion.
 *   GET /pulls/:id/smart-diff → SmartDiffResponse; 404 outside the workspace, 422 on a bad id
 * Computed per request from persisted pr_files + the latest review (no LLM, no DB writes).
 */
export default async function smartDiffRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/pulls/:id/smart-diff',
    { schema: { params: IdParams, response: { 200: SmartDiffResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return app.container.smartDiff.forPull(workspaceId, req.params.id);
    },
  );
}
