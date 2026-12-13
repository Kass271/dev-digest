import { describe, it, expect } from 'vitest';
import { renderProjectDoc } from '@devdigest/reviewer-core';
import { ReviewRunExecutor } from '../src/modules/reviews/run-executor.js';
import { printable } from '../src/modules/reviews/helpers.js';

describe('printable', () => {
  it('replaces control characters and line separators, keeps other text', () => {
    expect(printable('a\nb\r\tc\u0000\u001b\u007f\u0085  .md')).toBe('a?b??c??????.md');
    expect(printable('docs/тест file.md')).toBe('docs/тест file.md');
  });
});

describe('loadProjectContext', () => {
  async function load(resolveForRun: () => Promise<unknown>) {
    const lines: string[] = [];
    const container = { projectContext: { resolveForRun }, tokenizer: { count: () => 1 } };
    const executor = new ReviewRunExecutor(
      ...([container] as unknown as ConstructorParameters<typeof ReviewRunExecutor>),
    );
    const result = await executor['loadProjectContext'](
      'ws',
      {} as never,
      'agent',
      [],
      { info: (m: string) => lines.push(m) } as never,
    );
    return { result, lines };
  }

  it('records the rendered text and sanitises skipped paths in the log', async () => {
    const doc = { path: 'docs/a.md', text: 'hello', viaAgent: true, viaSkills: [] };
    const { result, lines } = await load(async () => ({
      commitSha: 'sha',
      docs: [doc],
      skipped: [{ path: 'docs/x\nfake .md', reason: 'missing' }],
    }));
    expect(result?.trace.included[0]?.sent_text).toBe(renderProjectDoc(doc));
    expect(lines).toContain('Warning: project document docs/x?fake?.md skipped (missing)');
  });

  it('sanitises the failure message', async () => {
    const { result, lines } = await load(async () => {
      throw new Error('cannot read docs/x\n.md');
    });
    expect(result).toBeUndefined();
    expect(lines).toEqual(['Warning: project context not loaded — cannot read docs/x?.md']);
  });
});
