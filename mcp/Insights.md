# mcp — Insights

### 2026-12-06 - S0 gate: MCP TypeScript SDK v2.4.0 meets every automated requirement
- **Category:** Improvement
- **Where:** `mcp/package.json` (`@modelcontextprotocol/server` 2.4.0, `@modelcontextprotocol/client` 2.4.0 dev, `zod` 4.6.7, all pinned exact), `mcp/Specs/devdigest-mcp-development-plan.md` §2 U1-U3/U7
- **Evidence:** A scripted gate (`node spike/gate.mjs`, Node 24.21, exit 0) passed: U1 `McpServer` + `registerTool({description,inputSchema,outputSchema,annotations})` + `instructions` (read back via `client.getInstructions()`), `StdioServerTransport` from `@modelcontextprotocol/server/stdio`, `InMemoryTransport.createLinkedPair()`; `z.object({...}).strict()` emits `additionalProperties:false`. U3: a tool with `outputSchema` may return `isError:true` without `structuredContent`. U7: Node `fetch` POST sends no `Origin` header. The SDK requires Zod **4** (`dependencies.zod ^4.2.0`), unlike Zod 3 in server/client.
- **Suggestion:** Keep v2 pinned exactly; record the Zod-4 split in `mcp/AGENTS.md`. The emitted input schema carries a `$schema` key and `z.number().int()` adds `maximum: 9007199254740991`, so set explicit bounds and count `$schema` in the `tools/list` size budget.

### 2026-12-06 - SDK input-validation errors come back as isError results with a fixed SDK prefix
- **Category:** Improvement
- **Where:** `mcp/node_modules/@modelcontextprotocol/server/dist/mcp-oHn3ureC.mjs:1642` (`validateToolInput`), plan §5.7 `invalid_input`
- **Evidence:** U2 in the S0 gate: invalid `repo`/`pr` returned `isError:true` (not a JSON-RPC error) with text `Input validation error: Invalid arguments for tool echo: repo: Invalid string: must match pattern …, pr: Too small …`. The text is built by the SDK from the Zod issues; there is no formatting hook.
- **Suggestion:** Do not re-validate in handlers. Put the forward-leading hint into each field's Zod error message (e.g. `repo: 'use "owner/name" of a repo imported in DevDigest'`, `agent: 'use a name or id from list_agents, or "all"'`) so the SDK text names the next step; the `invalid_input` code is this SDK result.
