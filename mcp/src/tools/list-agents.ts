import * as z from 'zod';
import { toAgentSummary } from '../domain/mappers.js';
import { execute, ok, type ToolDeps, type ToolResult } from './common.js';
import { AgentListSchema } from './schemas.js';

export const listAgents = {
  name: 'list_agents',
  config: {
    title: 'List DevDigest reviewer agents',
    description:
      'List the reviewer agents configured in DevDigest (id, name, model, enabled). Call this first to choose the agent for run_agent_on_pr. Read-only, no cost.',
    inputSchema: z.object({}).strict(),
    outputSchema: AgentListSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  handler:
    (deps: ToolDeps) =>
    (_args: Record<string, never>, signal?: AbortSignal): Promise<ToolResult> =>
      execute(deps, 'list_agents', {}, async () => {
        const agents = (await deps.api.listAgents(signal)).map(toAgentSummary);
        return ok({
          agents,
          count: agents.length,
          hint:
            agents.length === 0
              ? 'No agents configured — create one in DevDigest UI → Agents.'
              : 'Pass a name or id as run_agent_on_pr.agent, or "all" for every enabled agent.',
        });
      }),
};
