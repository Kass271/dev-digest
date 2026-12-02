import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { SKILL_LIMITS, Skill, SkillDetail, SkillType, SkillVersion } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { SkillsService } from './service.js';

/**
 * Skills module — reusable review guidance (configuration TEXT only; a skill
 * never executes anything). Agents link skills via /agents/:id/skills.
 *   GET    /skills                               → list (name asc, used_by_count)
 *   GET    /skills/:id                           → one skill + used_by
 *   POST   /skills                               → create (v1)
 *   PUT    /skills/:id                           → update (body change → new version)
 *   DELETE /skills/:id                           → delete (unlinks + re-versions agents)
 *   GET    /skills/:id/versions                  → history (newest first)
 *   GET    /skills/:id/versions/:version         → one version
 *   POST   /skills/:id/versions/:version/restore → restore as a new version
 */

const Name = z.string().regex(SKILL_LIMITS.NAME_PATTERN, 'kebab-case slug, max 64 chars');
const Description = z.string().max(SKILL_LIMITS.DESCRIPTION_MAX);
const Body = z.string().min(1).max(SKILL_LIMITS.BODY_MAX_CHARS);
const Version = z.number().int().positive();

const CreateSkillBody = z.object({
  name: Name,
  description: Description.optional(),
  type: SkillType,
  body: Body,
  source: z.enum(['manual', 'imported_file']).optional(),
});

const UpdateSkillBody = z.object({
  expected_version: Version.optional(),
  name: Name.optional(),
  description: Description.optional(),
  type: SkillType.optional(),
  body: Body.optional(),
  version_note: z.string().max(SKILL_LIMITS.VERSION_NOTE_MAX).optional(),
  enabled: z.boolean().optional(),
});

const RestoreBody = z.object({ expected_version: Version });

const DeleteResult = z.object({ ok: z.literal(true), unlinked_agents: z.number().int() });

const VersionParams = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new SkillsService(app.container);

  app.get('/skills', { schema: { response: { 200: z.array(Skill) } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  app.get(
    '/skills/:id',
    { schema: { params: IdParams, response: { 200: SkillDetail } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  app.post(
    '/skills',
    { schema: { body: CreateSkillBody, response: { 201: Skill } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const b = req.body;
      const skill = await service.create(workspaceId, {
        name: b.name,
        type: b.type,
        body: b.body,
        ...(b.description !== undefined ? { description: b.description } : {}),
        ...(b.source !== undefined ? { source: b.source } : {}),
      });
      reply.status(201);
      return skill;
    },
  );

  app.put(
    '/skills/:id',
    { schema: { params: IdParams, body: UpdateSkillBody, response: { 200: Skill } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.update(workspaceId, req.params.id, req.body);
    },
  );

  app.delete(
    '/skills/:id',
    { schema: { params: IdParams, response: { 200: DeleteResult } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.delete(workspaceId, req.params.id);
    },
  );

  app.get(
    '/skills/:id/versions',
    { schema: { params: IdParams, response: { 200: z.array(SkillVersion) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.listVersions(workspaceId, req.params.id);
    },
  );

  app.get(
    '/skills/:id/versions/:version',
    { schema: { params: VersionParams, response: { 200: SkillVersion } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getVersion(workspaceId, req.params.id, req.params.version);
    },
  );

  app.post(
    '/skills/:id/versions/:version/restore',
    { schema: { params: VersionParams, body: RestoreBody, response: { 200: Skill } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.restore(
        workspaceId,
        req.params.id,
        req.params.version,
        req.body.expected_version,
      );
    },
  );
}
