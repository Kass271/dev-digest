import { Writable } from 'node:stream';
import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import type { StructuredRequest, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { EvalRunExecutor } from '../src/modules/evals/run-executor.js';
import type { EvalCaseSnapshot, EvalRunSnapshot } from '../src/modules/evals/ports.js';
import { InMemoryEvalStore } from './helpers/eval-store.js';

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,2 +1,3 @@',
  ' const a = 1;',
  '+const SECRET_MARKER_DIFF = 2;',
  ' export {};',
  '',
].join('\n');

const finding = (line: number) => ({
  id: 'f1',
  severity: 'WARNING',
  category: 'bug',
  title: 'T',
  file: 'src/a.ts',
  start_line: line,
  end_line: line,
  rationale: 'r',
  confidence: 0.9,
});
const review = (findings: unknown[]) => ({ verdict: 'comment', summary: 's', score: 70, findings });

const caseOf = (n: number, expected: EvalCaseSnapshot['expected_output'] = []): EvalCaseSnapshot => ({
  id: `c${n}`,
  name: `case ${n}`,
  input_diff: DIFF,
  input_meta: { title: 'PR_TITLE_MARKER', description: null },
  expected_output: expected,
});

const snapshotOf = (cases: EvalCaseSnapshot[]): EvalRunSnapshot => ({
  workspaceId: 'ws',
  agentId: 'agent-1',
  agentName: 'Agent',
  scope: 'all',
  datasetVersion: 'ds-00000000',
  config: {
    provider: 'openai',
    model: 'm',
    system_prompt: 'SYSTEM_MARKER',
    strategy: 'single-pass',
    agent_version: 3,
    skills: [],
  },
  skills: [],
  cases,
});

const mustFind = { kind: 'must_find' as const, file: 'src/a.ts', start_line: 2 };

function logSink() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _e, cb) {
      for (const l of chunk.toString().split('\n').filter(Boolean)) lines.push(JSON.parse(l));
      cb();
    },
  });
  const app = Fastify({ logger: { level: 'info', stream } });
  return { lines, logger: app.log };
}

function setup(llm: MockLLMProvider | (() => Promise<MockLLMProvider>), clock = () => 1000) {
  const store = new InMemoryEvalStore();
  const sink = logSink();
  const resolveLlm = typeof llm === 'function' ? llm : async () => llm;
  const executor = new EvalRunExecutor({ store, resolveLlm, logger: sink.logger, now: clock });
  const start = async (snap: EvalRunSnapshot) => {
    const run = await store.createRun({
      workspaceId: snap.workspaceId,
      agentId: snap.agentId,
      scope: snap.scope,
      config: snap.config,
      datasetVersion: snap.datasetVersion,
      casesTotal: snap.cases.length,
    });
    await executor.executeRun(run.id, snap);
    return run.id;
  };
  return { store, sink, start };
}

class ScriptedLLM extends MockLLMProvider {
  n = 0;
  constructor(private script: (n: number) => Promise<unknown> | unknown) {
    super('openai');
  }
  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.n += 1;
    const data = await this.script(this.n);
    return {
      data: (req.schema as { parse(v: unknown): T }).parse(data),
      model: req.model,
      tokensIn: 1,
      tokensOut: 1,
      costUsd: 0.01,
      raw: '',
      attempts: 1,
    };
  }
}

describe('EvalRunExecutor', () => {
  it('AC-5: single-pass runs one LLM call per case (8 cases, 8 calls) and scores them', async () => {
    const llm = new MockLLMProvider('openai', { structured: review([finding(2)]) });
    const { store, start } = setup(llm);
    const id = await start(snapshotOf(Array.from({ length: 8 }, (_, i) => caseOf(i, [mustFind]))));
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(8);
    expect(store.results.every((r) => r.status === 'passed')).toBe(true);
    const run = store.runs.get(id)!;
    expect(run.casesDone).toBe(8);
    expect(run.finish).toMatchObject({ status: 'completed', casesPassed: 8, casesErrored: 0, recall: 1, precision: 1 });
  });

  it('AC-10: edits and deletes of cases during a run do not change what the run executes', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const llm = new ScriptedLLM(async () => {
      await gate;
      return review([finding(2)]);
    });
    const live = [caseOf(1, [mustFind]), caseOf(2, [mustFind])];
    const { store, start } = setup(llm);
    const snap = snapshotOf(structuredClone(live));
    const running = start(snap);
    // concurrent edit + delete on the "live" dataset
    live[0]!.expected_output = [];
    live[0]!.name = 'renamed';
    live.splice(1, 1);
    release();
    await running;
    expect(store.results.map((r) => r.caseName)).toEqual(['case 1', 'case 2']);
    expect(store.results.every((r) => r.status === 'passed')).toBe(true);
  });

  it('AC-31: an error in case 2 is stored as state and the run continues', async () => {
    const llm = new ScriptedLLM((n) => {
      if (n === 2) throw new Error('request timed out RAW_PROVIDER_TEXT');
      return review([finding(2)]);
    });
    const { store, start } = setup(llm);
    const id = await start(snapshotOf([caseOf(1, [mustFind]), caseOf(2, [mustFind]), caseOf(3, [mustFind])]));
    expect(store.results.map((r) => [r.status, r.error])).toEqual([
      ['passed', null],
      ['error', 'timeout'],
      ['passed', null],
    ]);
    expect(JSON.stringify(store.results)).not.toContain('RAW_PROVIDER_TEXT');
    expect(store.runs.get(id)!.finish).toMatchObject({ status: 'completed', casesErrored: 1, casesPassed: 2 });
  });

  it('AC-31: every case failing marks the run failed with the first reason', async () => {
    const llm = new ScriptedLLM(() => {
      throw new Error('boom');
    });
    const { store, start } = setup(llm);
    const id = await start(snapshotOf([caseOf(1, [mustFind]), caseOf(2, [mustFind])]));
    expect(store.runs.get(id)!.finish).toMatchObject({ status: 'failed', error: 'llm_error', casesErrored: 2 });
    expect(store.runs.get(id)!.casesDone).toBe(2);
  });

  it('AC-31: a missing provider gives llm_unavailable', async () => {
    const { store, start } = setup(async () => {
      throw new Error('no key SECRET_KEY_TEXT');
    });
    const id = await start(snapshotOf([caseOf(1, [mustFind])]));
    expect(store.results[0]).toMatchObject({ status: 'error', error: 'llm_unavailable' });
    expect(store.runs.get(id)!.finish).toMatchObject({ status: 'failed', error: 'llm_unavailable' });
  });

  it('AC-31: invalid model output gives invalid_output', async () => {
    const llm = new ScriptedLLM(() => ({ not: 'a review' }));
    const { store, start } = setup(llm);
    await start(snapshotOf([caseOf(1, [mustFind])]));
    expect(store.results[0]).toMatchObject({ status: 'error', error: 'invalid_output' });
  });

  it('AC-44: logs hold ids and numbers only, never prompt, diff, title or error text', async () => {
    const llm = new ScriptedLLM((n) => {
      if (n === 2) throw new Error('RAW_PROVIDER_TEXT');
      return review([finding(2)]);
    });
    const { sink, start } = setup(llm);
    await start(snapshotOf([caseOf(1, [mustFind]), caseOf(2, [mustFind])]));
    const text = JSON.stringify(sink.lines);
    for (const marker of ['SYSTEM_MARKER', 'SECRET_MARKER_DIFF', 'PR_TITLE_MARKER', 'RAW_PROVIDER_TEXT']) {
      expect(text).not.toContain(marker);
    }
    expect(sink.lines.map((l) => l.msg)).toEqual(['run started', 'case finished', 'case finished', 'run finished']);
    expect(sink.lines[0]).toMatchObject({ agentId: 'agent-1', agentVersion: 3, cases: 2 });
    expect(sink.lines[2]).toMatchObject({ caseId: 'c2', status: 'error', reason: 'llm_error' });
  });

  it('AC-46: one null cost makes the run cost null', async () => {
    const llm = new ScriptedLLM((n) => review([finding(2)]));
    const orig = llm.completeStructured.bind(llm);
    llm.completeStructured = (async (req: StructuredRequest<unknown>) => {
      const r = await orig(req);
      return llm.n === 2 ? { ...r, costUsd: null } : r;
    }) as typeof llm.completeStructured;
    const { store, start } = setup(llm);
    const id = await start(snapshotOf([caseOf(1, [mustFind]), caseOf(2, [mustFind]), caseOf(3, [mustFind])]));
    expect(store.results.map((r) => r.costUsd)).toEqual([0.01, null, 0.01]);
    expect(store.runs.get(id)!.finish!.costUsd).toBeNull();
  });

  it('never rethrows when the store fails', async () => {
    const { store, start } = setup(new MockLLMProvider('openai', { structured: review([]) }));
    store.saveCaseResult = async () => {
      throw new Error('db down');
    };
    await expect(start(snapshotOf([caseOf(1)]))).resolves.toBeTypeOf('string');
  });
});
