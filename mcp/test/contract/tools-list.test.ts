import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectClient } from '../helpers/mcp-client.js';

/**
 * Contract of `tools/list` + `instructions` (plan AC-1, AC-9, S-11): exactly five
 * tools, flat scalar inputs, annotations, and the context-size budgets.
 */

type JsonSchema = {
  type?: string;
  properties?: Record<string, JsonSchema & { description?: string; enum?: unknown[] }>;
  required?: string[];
  additionalProperties?: boolean;
};
type Tool = {
  name: string;
  description?: string;
  inputSchema: JsonSchema;
  outputSchema?: JsonSchema;
  annotations?: Record<string, boolean>;
};

let ctx: Awaited<ReturnType<typeof connectClient>>;
let tools: Tool[];
let listJson: string;
let instructions: string | undefined;

beforeAll(async () => {
  ctx = await connectClient();
  const res = await ctx.client.listTools();
  tools = res.tools as Tool[];
  listJson = JSON.stringify(res);
  instructions = ctx.client.getInstructions();
});
afterAll(() => ctx.close());

const byName = (n: string) => tools.find((t) => t.name === n) as Tool;
const SCALAR = new Set(['string', 'integer', 'number', 'boolean']);

describe('tools/list contract', () => {
  it('exposes exactly the five DevDigest tools in order', () => {
    expect(tools.map((t) => t.name)).toEqual([
      'list_agents',
      'run_agent_on_pr',
      'get_findings',
      'get_conventions',
      'get_blast_radius',
    ]);
  });

  it('every input schema is a closed object of scalar properties only', () => {
    for (const t of tools) {
      expect(t.inputSchema.type, t.name).toBe('object');
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      for (const [prop, schema] of Object.entries(t.inputSchema.properties ?? {})) {
        expect(SCALAR.has(schema.type ?? ''), `${t.name}.${prop} type=${schema.type}`).toBe(true);
      }
    }
  });

  it('list_agents takes no arguments', () => {
    expect(byName('list_agents').inputSchema.properties ?? {}).toEqual({});
    expect(byName('list_agents').inputSchema.required ?? []).toEqual([]);
  });

  it.each([
    ['run_agent_on_pr', ['repo', 'pr', 'agent']],
    ['get_findings', ['repo', 'pr']],
    ['get_conventions', ['repo']],
    ['get_blast_radius', ['repo', 'pr']],
  ])('%s requires exactly %j', (name, required) => {
    expect([...(byName(name).inputSchema.required ?? [])].sort()).toEqual([...required].sort());
  });

  it('the cut parameters do not exist (rev 2, C-5)', () => {
    for (const t of tools) {
      for (const cut of ['response_format', 'limit', 'include_candidates']) {
        expect(Object.keys(t.inputSchema.properties ?? {}), t.name).not.toContain(cut);
      }
    }
  });

  it('annotations: only run_agent_on_pr writes', () => {
    for (const t of tools) {
      const write = t.name === 'run_agent_on_pr';
      expect(t.annotations?.['readOnlyHint'], t.name).toBe(!write);
      expect(t.annotations?.['destructiveHint'], t.name).toBe(false);
      expect(t.annotations?.['idempotentHint'], t.name).toBe(!write);
    }
    expect(byName('run_agent_on_pr').annotations?.['openWorldHint']).toBe(true);
  });

  it('output schemas are declared for every tool except get_blast_radius (wire budget)', () => {
    for (const t of tools) expect(Boolean(t.outputSchema), t.name).toBe(t.name !== 'get_blast_radius');
  });

  it('get_blast_radius is a real read tool now', () => {
    expect(byName('get_blast_radius').description).not.toMatch(/NOT IMPLEMENTED/i);
    expect(byName('get_blast_radius').annotations?.['readOnlyHint']).toBe(true);
  });

  it('no tool name contains "pull_request" (the self-review gate hook matches mcp__.*pull_request.*)', () => {
    for (const t of tools) expect(t.name).not.toContain('pull_request');
  });
});

describe('context budgets (plan §7.2)', () => {
  it('instructions are set and ≤ 1,200 chars', () => {
    expect(instructions).toMatch(/^DevDigest is the user's local AI pull-request reviewer/);
    expect(instructions?.length).toBeLessThanOrEqual(1_200);
    // Live check 13: with list_agents in hand, the model ran "the closest match" for an unknown agent.
    expect(instructions).toContain('If the requested agent is not in list_agents, do not run a similar one');
  });

  it('each description ≤ 300 chars; each property description ≤ 120 chars', () => {
    for (const t of tools) {
      expect(t.description?.length ?? 0, t.name).toBeLessThanOrEqual(300);
      expect(t.description?.length ?? 0, t.name).toBeGreaterThan(50);
      for (const [prop, s] of Object.entries(t.inputSchema.properties ?? {})) {
        expect(s.description, `${t.name}.${prop}`).toBeTruthy();
        expect(s.description?.length ?? 0, `${t.name}.${prop}`).toBeLessThanOrEqual(120);
      }
    }
  });

  // AC-9 (rev 2.2): the model reads name + description + input schema (Claude API tool shape has no
  // output-schema field); outputSchema/annotations/title are client-side, validation-only.
  it('model-visible tool definitions (name + description + inputSchema) are ≤ 5,000 chars', () => {
    const visible = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
    const size = JSON.stringify(visible).length;
    process.stderr.write(`model-visible tools: ${size} chars; instructions: ${instructions?.length}; tools/list wire: ${listJson.length}\n`);
    expect(size).toBeLessThanOrEqual(5_000);
  });

  it('the whole tools/list wire response stays ≤ 10,000 chars (guard against schema growth)', () => {
    expect(listJson.length).toBeLessThanOrEqual(10_000);
  });
});
