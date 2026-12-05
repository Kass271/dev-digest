import { describe, it, expect } from 'vitest';
import type { LLMProvider, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider, MockGitClient } from '../../server/src/adapters/mocks.js';
import { reviewPullRequest } from '../src/index.js';

/**
 * Engine-level test for reviewPullRequest (the core lifted out of the server's
 * runOneAgent). Uses the server's mock LLM + git so we exercise the real
 * assemble → completeStructured → reduce → grounding pipeline with no DB/SSE.
 */
describe('reviewPullRequest (engine)', () => {
  // One grounded finding (line 11 is in the MockGitClient diff) + one
  // hallucinated finding (line 999) the grounding gate must drop.
  const fixture = {
    verdict: 'request_changes',
    summary: 'secret key committed',
    score: 38,
    findings: [
      {
        id: 'f1',
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key',
        file: 'src/config.ts',
        start_line: 11,
        end_line: 11,
        rationale: 'sk_live in diff',
        confidence: 0.98,
        kind: 'finding',
      },
      {
        id: 'f-hallucinated',
        severity: 'WARNING',
        category: 'bug',
        title: 'phantom finding on a line not in the diff',
        file: 'src/config.ts',
        start_line: 999,
        end_line: 999,
        rationale: 'not real',
        confidence: 0.3,
        kind: 'finding',
      },
    ],
  };

  it('single-pass: assembles, grounds, drops the hallucinated finding', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();

    const events: string[] = [];
    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'gpt-4.1',
      diff,
      llm,
      task: 'Review PR #482',
      onEvent: (e) => events.push(e.msg),
    });

    expect(outcome.mode).toBe('single-pass');
    expect(outcome.grounding).toBe('1/2 passed');
    expect(outcome.review.findings).toHaveLength(1);
    expect(outcome.review.findings[0]!.start_line).toBe(11);
    expect(outcome.dropped).toHaveLength(1);
    // Score is derived from the SURVIVING findings, not the model's self-reported
    // 38: one CRITICAL remains after grounding ⇒ 100 − 35 = 65.
    expect(outcome.review.score).toBe(65);
    // progress is surfaced (server bridges this onto SSE; runner logs it)
    expect(events.some((m) => m.includes('Citation grounding'))).toBe(true);
  });

  it('score is deterministic from findings: a clean approve scores 100', async () => {
    // Model "approves" but reports a nonsense low score (the cheap-model bug).
    // The engine must ignore that and score the zero findings as a perfect 100.
    const clean = { verdict: 'approve', summary: 'looks good', score: 10, findings: [] };
    const llm = new MockLLMProvider('openai', { structured: clean });
    const diff = await new MockGitClient().diff();

    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'deepseek/deepseek-v4-flash',
      diff,
      llm,
      task: 'Review PR #5',
    });

    expect(outcome.review.findings).toHaveLength(0);
    expect(outcome.review.score).toBe(100);
  });

  it('checkCancelled throwing aborts before the LLM call', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    await expect(
      reviewPullRequest({
        systemPrompt: 's',
        model: 'gpt-4.1',
        diff,
        llm,
        checkCancelled: () => {
          throw new Error('cancelled');
        },
      }),
    ).rejects.toThrow('cancelled');
  });

  it('forwards sessionId to every LLM call (OpenRouter session grouping)', async () => {
    const seen: (string | undefined)[] = [];
    const recorder: LLMProvider = {
      id: 'openrouter',
      async completeStructured<T>(req): Promise<StructuredResult<T>> {
        seen.push(req.sessionId);
        return {
          data: fixture as unknown as T,
          model: req.model,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: 0,
          raw: '',
          attempts: 1,
        };
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('not used');
      },
      async embed() {
        return [];
      },
    };
    const diff = await new MockGitClient().diff();
    await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm: recorder, sessionId: 'sess-abc' });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s === 'sess-abc')).toBe(true);
  });

  describe('intent', () => {
    const intent = {
      summary: 'Adds config', type: 'chore', confidence_level: 'medium' as const,
      in_scope: ['config'], out_of_scope: [], acceptance: [],
    };
    const labelled = {
      ...fixture,
      findings: [{ ...fixture.findings[0]!, outside_intent: true }],
    };

    it('a CRITICAL finding labelled outside_intent survives grounding with the same severity and score', async () => {
      const diff = await new MockGitClient().diff();
      const withIntent = await reviewPullRequest({
        systemPrompt: 's', model: 'm', diff, intent,
        llm: new MockLLMProvider('openai', { structured: labelled }),
      });
      const plain = await reviewPullRequest({
        systemPrompt: 's', model: 'm', diff,
        llm: new MockLLMProvider('openai', { structured: { ...labelled, findings: [fixture.findings[0]!] } }),
      });
      const f = withIntent.review.findings[0]!;
      expect(f.severity).toBe('CRITICAL');
      expect(f.outside_intent).toBe(true);
      expect(withIntent.review.score).toBe(plain.review.score);
      expect(withIntent.review.score).toBe(65);
    });

    it('without intent the label is nulled but severity and score are unchanged', async () => {
      const diff = await new MockGitClient().diff();
      const out = await reviewPullRequest({
        systemPrompt: 's', model: 'm', diff,
        llm: new MockLLMProvider('openai', { structured: labelled }),
      });
      expect(out.review.findings[0]!.outside_intent).toBeNull();
      expect(out.review.findings[0]!.severity).toBe('CRITICAL');
      expect(out.review.score).toBe(65);
    });

    it('sends the intent section to the model, records it, and emits intent.attached', async () => {
      const diff = await new MockGitClient().diff();
      const llm = new MockLLMProvider('openai', { structured: labelled });
      const events: { msg: string; data?: unknown }[] = [];
      const out = await reviewPullRequest({
        systemPrompt: 's', model: 'm', diff, intent, llm, onEvent: (e) => events.push(e),
      });
      const req = llm.calls.find((c) => c.method === 'completeStructured')!.req as { messages: { content: string }[] };
      expect(req.messages[1]!.content).toContain('<untrusted source="pr-intent">');
      expect(req.messages[0]!.content).toContain('PR INTENT');
      expect(out.assembly.intent).toContain('pr-intent');
      const ev = events.find((e) => (e.data as { event?: string } | undefined)?.event === 'intent.attached');
      expect(ev?.data).toMatchObject({ event: 'intent.attached', level: 'medium' });
      expect(ev?.msg).toBe('PR intent attached (confidence: medium)');
    });

    it('no intent: no event and an unchanged prompt', async () => {
      const diff = await new MockGitClient().diff();
      const llm = new MockLLMProvider('openai', { structured: labelled });
      const events: string[] = [];
      await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm, onEvent: (e) => events.push(e.msg) });
      expect(events.some((m) => m.includes('PR intent'))).toBe(false);
      const req = llm.calls.find((c) => c.method === 'completeStructured')!.req as { messages: { content: string }[] };
      expect(req.messages[1]!.content).not.toContain('## PR intent');
    });
  });
});
