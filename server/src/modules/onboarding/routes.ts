import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ONBOARDING_LIMITS, OnboardingTourResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Onboarding Tour — a generated guide to one repository.
 *   GET  /repos/:id/onboarding          → stored tour (or null) + `generating`, `index_changed`
 *   POST /repos/:id/onboarding/generate → one LLM call; replaces the tour; rate-limited (LLM spend)
 */
export default async function onboardingRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = app.container.onboarding;

  app.get(
    '/repos/:id/onboarding',
    { schema: { params: IdParams, response: { 200: OnboardingTourResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getTour(workspaceId, req.params.id);
    },
  );

  app.post(
    '/repos/:id/onboarding/generate',
    {
      schema: {
        params: IdParams,
        body: z.object({}).nullish(),
        response: { 200: OnboardingTourResponse },
      },
      config: {
        rateLimit: { max: ONBOARDING_LIMITS.GENERATE_RATE_LIMIT, timeWindow: '1 minute' },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.generate(workspaceId, req.params.id, req.log);
    },
  );
}
