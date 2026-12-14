import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  AgentContextRow,
  ProjectContextAttachments,
  ProjectDocumentContent,
  ProjectDocumentList,
  SaveContextAttachments,
  SkillContextRow,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { AgentAttachmentParams, DocumentQuery, RepoParams, SkillAttachmentParams } from './schemas.js';

/**
 * Project context: a repository's Markdown documents and their attachments.
 *   GET /repos/:repoId/context/documents                        → listing
 *   GET /repos/:repoId/context/documents/content?path=          → one document
 *   GET /repos/:repoId/context/attachments                      → per agent and skill
 *   PUT /repos/:repoId/context/attachments/agents/:agentId      → replace the set
 *   PUT /repos/:repoId/context/attachments/skills/:skillId      → replace the set
 */
export default async function projectContextRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = app.container.projectContext;

  app.get(
    '/repos/:repoId/context/documents',
    { schema: { params: RepoParams, response: { 200: ProjectDocumentList } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.listDocuments(workspaceId, req.params.repoId);
    },
  );

  app.get(
    '/repos/:repoId/context/documents/content',
    {
      schema: {
        params: RepoParams,
        querystring: DocumentQuery,
        response: { 200: ProjectDocumentContent },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getDocument(workspaceId, req.params.repoId, req.query.path);
    },
  );

  app.get(
    '/repos/:repoId/context/attachments',
    { schema: { params: RepoParams, response: { 200: ProjectContextAttachments } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getAttachments(workspaceId, req.params.repoId);
    },
  );

  app.put(
    '/repos/:repoId/context/attachments/agents/:agentId',
    {
      schema: {
        params: AgentAttachmentParams,
        body: SaveContextAttachments,
        response: { 200: AgentContextRow },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const { repoId, agentId } = req.params;
      return service.saveAgent(workspaceId, repoId, agentId, req.body.paths);
    },
  );

  app.put(
    '/repos/:repoId/context/attachments/skills/:skillId',
    {
      schema: {
        params: SkillAttachmentParams,
        body: SaveContextAttachments,
        response: { 200: SkillContextRow },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const { repoId, skillId } = req.params;
      return service.saveSkill(workspaceId, repoId, skillId, req.body.paths);
    },
  );
}
