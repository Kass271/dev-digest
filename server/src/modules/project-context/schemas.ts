import { z } from 'zod';

/** `/repos/:repoId/context/...` */
export const RepoParams = z.object({ repoId: z.string().uuid() });
export const AgentAttachmentParams = RepoParams.extend({ agentId: z.string().uuid() });
export const SkillAttachmentParams = RepoParams.extend({ skillId: z.string().uuid() });

/** Path syntax beyond these bounds is checked by the service (`invalid_path`). */
export const DocumentQuery = z.object({ path: z.string().min(1).max(1024) });
