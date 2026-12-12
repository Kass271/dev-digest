import type { McpServer } from '@modelcontextprotocol/server';
import type { ToolDeps } from './common.js';
import { getBlastRadius } from './get-blast-radius.js';
import { getConventions } from './get-conventions.js';
import { getFindings } from './get-findings.js';
import { listAgents } from './list-agents.js';
import { runAgentOnPr } from './run-agent-on-pr.js';

/** The five tools, in the order `tools/list` shows them. */
export const TOOLS = [listAgents, runAgentOnPr, getFindings, getConventions, getBlastRadius] as const;

/**
 * Registers every tool. SDK specifics stay in this file and `server.ts`
 * (plan R1): handlers get the parsed args and the request's abort signal.
 */
export function registerTools(server: McpServer, deps: ToolDeps): void {
  server.registerTool(listAgents.name, listAgents.config, (args, ctx) =>
    listAgents.handler(deps)(args as Record<string, never>, ctx.mcpReq.signal),
  );
  server.registerTool(runAgentOnPr.name, runAgentOnPr.config, (args, ctx) =>
    runAgentOnPr.handler(deps)(args, ctx.mcpReq.signal),
  );
  server.registerTool(getFindings.name, getFindings.config, (args, ctx) =>
    getFindings.handler(deps)(args, ctx.mcpReq.signal),
  );
  server.registerTool(getConventions.name, getConventions.config, (args, ctx) =>
    getConventions.handler(deps)(args, ctx.mcpReq.signal),
  );
  server.registerTool(getBlastRadius.name, getBlastRadius.config, (args, ctx) =>
    getBlastRadius.handler(deps)(args, ctx.mcpReq.signal),
  );
}
