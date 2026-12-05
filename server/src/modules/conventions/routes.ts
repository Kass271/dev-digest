import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ConventionAcceptResult, ConventionCandidate, ConventionUpdate } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ConventionsService } from './service.js';

/**
 * Conventions module — repo analysis → convention candidates → skill.
 *   POST   /repos/:id/conventions/extract → sample files, LLM, grounded candidates
 *   GET    /repos/:id/conventions         → candidates for the repo
 *   PATCH  /conventions/:id               → "Edit first" (rule text)
 *   POST   /conventions/:id/accept        → accept + rebuild the repo-conventions skill
 *   DELETE /conventions/:id               → reject
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ConventionsService(app.container);
  const List = z.array(ConventionCandidate);

  app.post(
    '/repos/:id/conventions/extract',
    {
      schema: { params: IdParams, response: { 200: List } },
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.extract(workspaceId, req.params.id, req.log);
    },
  );

  app.get(
    '/repos/:id/conventions',
    { schema: { params: IdParams, response: { 200: List } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.list(workspaceId, req.params.id);
    },
  );

  app.patch(
    '/conventions/:id',
    { schema: { params: IdParams, body: ConventionUpdate, response: { 200: ConventionCandidate } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.updateRule(workspaceId, req.params.id, req.body.rule);
    },
  );

  app.post(
    '/conventions/:id/accept',
    { schema: { params: IdParams, response: { 200: ConventionAcceptResult } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.accept(workspaceId, req.params.id);
    },
  );

  app.delete(
    '/conventions/:id',
    { schema: { params: IdParams, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.reject(workspaceId, req.params.id);
    },
  );
}
