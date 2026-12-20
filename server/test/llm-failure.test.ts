import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { classifyLlmFailure } from '../src/platform/llm-failure.js';
import { TimeoutError } from '../src/platform/resilience.js';

describe('classifyLlmFailure', () => {
  it('reads a deadline or an abort as a timeout', () => {
    expect(classifyLlmFailure(new TimeoutError(10))).toBe('timeout');
    expect(classifyLlmFailure(new Error('Request timed out.'))).toBe('timeout');
    expect(classifyLlmFailure(new Error('This operation was aborted'))).toBe('timeout');
  });

  it('reads a schema or parse failure as invalid output', () => {
    for (const message of [
      'OpenAI structured output failed schema validation',
      'OpenRouter structured output failed schema validation for OnboardingNarrative',
      'Unexpected token in JSON at position 0',
    ]) {
      expect(classifyLlmFailure(new Error(message)), message).toBe('invalid_output');
    }
    expect(classifyLlmFailure(z.string().safeParse(1).error)).toBe('invalid_output');
  });

  it('reads a MockLLMProvider fixture failure as invalid output', async () => {
    const llm = new MockLLMProvider('openrouter', { structured: {} });
    const err = await llm
      .completeStructured({
        model: 'm',
        schema: z.object({ a: z.string() }),
        schemaName: 'X',
        messages: [],
      })
      .catch((e: unknown) => e);
    expect(classifyLlmFailure(err)).toBe('invalid_output');
  });

  it('reads anything else as an LLM error, looking only at the start of the message', () => {
    expect(classifyLlmFailure(new Error('429 rate limited'))).toBe('llm_error');
    expect(classifyLlmFailure('boom')).toBe('llm_error');
    expect(classifyLlmFailure(undefined)).toBe('llm_error');
    expect(classifyLlmFailure(new Error(`${'x'.repeat(600)} schema timeout`))).toBe('llm_error');
  });
});
