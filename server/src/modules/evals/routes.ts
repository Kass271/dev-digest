import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  EVAL_LIMITS,
  EvalCase,
  EvalCaseDraft,
  EvalCaseInput,
  EvalCaseListItem,
  EvalDashboard,
  EvalOverview,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunStartInput,
  EvalRunSummary,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Eval cases (the regression set of an agent).
 *   GET    /agents/:id/eval-cases        → cases with latest-result status
 *   POST   /agents/:id/eval-cases        → create (201)
 *   PUT    /eval-cases/:id               → update
 *   DELETE /eval-cases/:id               → delete (run results keep their snapshot)
 *   POST   /findings/:id/eval-case-draft → unsaved draft from a triaged finding
 * Eval runs:
 *   POST   /agents/:id/eval-runs         → start a run (202); rate limited with run-all
 *   GET    /agents/:id/eval-dashboard    → ?days=7|30|90 (default 30)
 *   GET    /eval-runs/:id                → run detail
 *   GET    /evals/overview               → cards + recent runs of all agents
 *   POST   /evals/run-all                → a full run per eligible agent (202)
 */
const RunStartLimit = {
  rateLimit: {
    max: EVAL_LIMITS.runStartsPerMinute,
    timeWindow: '1 minute',
    groupId: 'eval-run-start',
  },
};
const DashboardQuery = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((d): d is 7 | 30 | 90 => (EVAL_LIMITS.rangeDays as readonly number[]).includes(d), {
      message: 'days must be 7, 30 or 90',
    })
    .default(EVAL_LIMITS.rangeDaysDefault),
});

export default async function evalsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = app.container.evals;
  const runs = app.container.evalRuns;

  app.get(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, response: { 200: z.array(EvalCaseListItem) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.list(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, body: EvalCaseInput, response: { 201: EvalCase } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const created = await service.create(workspaceId, req.params.id, req.body);
      return reply.code(201).send(created);
    },
  );

  app.put(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: EvalCaseInput, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.update(workspaceId, req.params.id, req.body);
    },
  );

  app.delete(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.remove(workspaceId, req.params.id);
    },
  );

  app.post(
    '/findings/:id/eval-case-draft',
    { schema: { params: IdParams, body: z.object({}).nullish(), response: { 200: EvalCaseDraft } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.draftFromFinding(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-runs',
    {
      schema: { params: IdParams, body: EvalRunStartInput.nullish(), response: { 202: EvalRunSummary } },
      config: RunStartLimit,
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const started = await runs.startRun(workspaceId, req.params.id, req.body?.case_ids);
      return reply.code(202).send(started);
    },
  );

  app.get(
    '/agents/:id/eval-dashboard',
    { schema: { params: IdParams, querystring: DashboardQuery, response: { 200: EvalDashboard } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return runs.dashboard(workspaceId, req.params.id, req.query.days);
    },
  );

  app.get(
    '/eval-runs/:id',
    { schema: { params: IdParams, response: { 200: EvalRunDetail } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return runs.getRunDetail(workspaceId, req.params.id);
    },
  );

  app.get('/evals/overview', { schema: { response: { 200: EvalOverview } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return runs.overview(workspaceId);
  });

  app.post(
    '/evals/run-all',
    { schema: { body: z.object({}).nullish(), response: { 202: EvalRunAllResult } }, config: RunStartLimit },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      return reply.code(202).send(await runs.runAll(workspaceId));
    },
  );
}
