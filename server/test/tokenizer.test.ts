import { describe, it, expect } from 'vitest';
import { getEncoding } from 'js-tiktoken';
import { TiktokenTokenizer } from '../src/adapters/tokenizer/index.js';

const tokenizer = new TiktokenTokenizer();

describe('TiktokenTokenizer', () => {
  it('counts a 60k unbroken run without blocking', () => {
    tokenizer.count('warm up');
    const started = performance.now();
    const count = tokenizer.count('a'.repeat(60_000));
    expect(performance.now() - started).toBeLessThan(5_000);
    // 'aaaaaaaa' is one cl100k token.
    expect(count).toBe(7_500);
  }, 20_000);

  it('matches the whole-text encoding on normal text', () => {
    const text = [
      '# Title\n\nThe reviewer reads each changed file, then reports findings.\n',
      '```ts\nexport function add(a: number, b: number): number {\n  return a + b;\n}\n```\n',
      '- item one    with   spaces\n- пункт два\n- emoji 🚀 done\n\n\n',
    ]
      .join('')
      .repeat(40);
    expect(tokenizer.count(text)).toBe(getEncoding('cl100k_base').encode(text).length);
  });

  it('counts a special-token literal as text and stays on the real encoder', () => {
    const fresh = new TiktokenTokenizer();
    const text = 'before <|endoftext|> after';
    expect(fresh.count(text)).toBe(getEncoding('cl100k_base').encode(text, [], []).length);
    expect(fresh.count('a'.repeat(800))).toBe(100);
  });

  it('counts empty text as zero', () => {
    expect(tokenizer.count('')).toBe(0);
  });
});
