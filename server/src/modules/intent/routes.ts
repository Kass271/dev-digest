import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { IntentDeriveRequest, PrIntentResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Intent module — the derived PR intent (summary, scope, confidence, sources).
 *   GET  /pulls/:id/intent → stored intent (or null) + `stale`; 404 outside the workspace
 *   POST /pulls/:id/intent → (re)derive on demand; rate-limited (LLM spend)
 * Review runs derive intent themselves (ReviewRunExecutor → container.intent).
 */
export default async function intentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/pulls/:id/intent',
    { schema: { params: IdParams, response: { 200: PrIntentResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return app.container.intent.getForPull(workspaceId, req.params.id);
    },
  );

  app.post(
    '/pulls/:id/intent',
    {
      schema: { params: IdParams, body: IntentDeriveRequest.nullish(), response: { 200: PrIntentResponse } },
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const { response: res, latencyMs } = await app.container.intent.deriveForPull(
        workspaceId,
        req.params.id,
        req.body?.force ?? false,
      );
      req.log.info(
        {
          prId: req.params.id,
          cache: res.cached ? 'hit' : 'miss',
          latencyMs,
          provider: res.intent?.provider,
          model: res.intent?.model,
          level: res.intent?.confidence_level,
          sources: res.intent?.sources.length,
          unresolved: res.intent?.unresolved_refs.length,
          costUsd: res.intent?.cost_usd,
        },
        'intent: derived',
      );
      return res;
    },
  );
}
