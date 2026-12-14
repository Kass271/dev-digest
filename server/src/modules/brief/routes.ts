import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { BRIEF_LIMITS, PrBriefResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * PR Why + Risk Brief.
 *   GET  /pulls/:id/brief → stored brief (or null) + `stale`, `generating`
 *   POST /pulls/:id/brief → one LLM call; replaces the brief; rate-limited (LLM spend)
 */
export default async function briefRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = app.container.brief;

  app.get(
    '/pulls/:id/brief',
    { schema: { params: IdParams, response: { 200: PrBriefResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  app.post(
    '/pulls/:id/brief',
    {
      schema: {
        params: IdParams,
        body: z.object({}).nullish(),
        response: { 200: PrBriefResponse },
      },
      config: {
        rateLimit: { max: BRIEF_LIMITS.GENERATE_RATE_LIMIT, timeWindow: '1 minute' },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.generate(workspaceId, req.params.id, req.log);
    },
  );
}
