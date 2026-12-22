import { describe, it, expect } from 'vitest';
import type { EvalCaseInput } from '@devdigest/shared';
import {
  validateCaseInput,
  slugify,
  nextFreeName,
  fileSectionOf,
} from '../src/modules/evals/helpers.js';

const DIFF = [
  'diff --git a/src/config.ts b/src/config.ts',
  '--- a/src/config.ts',
  '+++ b/src/config.ts',
  '@@ -10,3 +10,4 @@',
  '   port: 3000,',
  '+  key: 1,',
  '   redisUrl: x,',
  'diff --git a/src/other.ts b/src/other.ts',
  '--- a/src/other.ts',
  '+++ b/src/other.ts',
  '@@ -1,1 +1,2 @@',
  ' a',
  '+b',
].join('\n');

const base = (over: Partial<EvalCaseInput> = {}): EvalCaseInput => ({
  owner_kind: 'agent',
  name: 'stripe-key-leak',
  input_diff: DIFF,
  expected_output: [{ kind: 'must_find', file: 'src/config.ts', start_line: 11 }],
  ...over,
});
const code = (input: EvalCaseInput, names: string[] = [], count = 0) =>
  validateCaseInput(input, names, count)?.code ?? null;

describe('validateCaseInput', () => {
  it('accepts a valid case; end_line defaults to start_line', () => {
    expect(validateCaseInput(base(), [], 0)).toBeNull();
  });

  it('name_required for an empty or whitespace name', () => {
    expect(code(base({ name: '   ' }))).toBe('name_required');
    expect(code(base({ name: '' }))).toBe('name_required');
  });

  it('name_too_long over 80 chars', () => {
    expect(code(base({ name: 'x'.repeat(81) }))).toBe('name_too_long');
    expect(code(base({ name: 'x'.repeat(80) }))).toBeNull();
  });

  it('duplicate_case_name is case-insensitive and 409', () => {
    const v = validateCaseInput(base({ name: 'Stripe-Key-Leak' }), ['stripe-key-leak'], 1);
    expect(v?.code).toBe('duplicate_case_name');
    expect(v?.status).toBe(409);
  });

  it('diff_too_large before parsing; invalid_diff for text without files', () => {
    expect(code(base({ input_diff: 'x'.repeat(100_001) }))).toBe('diff_too_large');
    expect(code(base({ input_diff: 'hello' }))).toBe('invalid_diff');
  });

  it('too_many_expectations over 20', () => {
    const e = { kind: 'must_not_flag' as const, file: 'src/config.ts', start_line: 11 };
    expect(code(base({ expected_output: Array(21).fill(e) }))).toBe('too_many_expectations');
    expect(code(base({ expected_output: Array(20).fill(e) }))).toBeNull();
  });

  it('pr_meta_too_long', () => {
    expect(code(base({ input_meta: { title: 'x'.repeat(301) } }))).toBe('pr_meta_too_long');
    expect(code(base({ input_meta: { description: 'x'.repeat(10_001) } }))).toBe('pr_meta_too_long');
  });

  it('invalid_line_range for start < 1 or end < start', () => {
    const f = 'src/config.ts';
    expect(code(base({ expected_output: [{ kind: 'must_find', file: f, start_line: 0 }] }))).toBe(
      'invalid_line_range',
    );
    expect(
      code(base({ expected_output: [{ kind: 'must_find', file: f, start_line: 11, end_line: 10 }] })),
    ).toBe('invalid_line_range');
  });

  it('expectation_file_not_in_diff', () => {
    const v = validateCaseInput(
      base({ expected_output: [{ kind: 'must_find', file: 'nope.ts', start_line: 1 }] }),
      [],
      0,
    );
    expect(v?.code).toBe('expectation_file_not_in_diff');
    expect(v?.details).toEqual({ expectation: 1 });
  });

  it('expectation_outside_diff for must_find only', () => {
    const f = 'src/config.ts';
    expect(code(base({ expected_output: [{ kind: 'must_find', file: f, start_line: 90 }] }))).toBe(
      'expectation_outside_diff',
    );
    expect(code(base({ expected_output: [{ kind: 'must_not_flag', file: f, start_line: 90 }] }))).toBeNull();
  });

  it('a must_find range that touches one hunk line passes', () => {
    const f = 'src/config.ts';
    expect(
      code(base({ expected_output: [{ kind: 'must_find', file: f, start_line: 1, end_line: 10 }] })),
    ).toBeNull();
  });

  it('end_line 2_147_483_647 answers immediately', () => {
    const t0 = process.cpuUsage();
    const c = code(
      base({
        expected_output: [
          { kind: 'must_find', file: 'src/config.ts', start_line: 1, end_line: 2_147_483_647 },
        ],
      }),
    );
    const t = process.cpuUsage(t0);
    expect(c).toBeNull();
    expect((t.user + t.system) / 1000).toBeLessThan(50);
  });

  it('too_many_cases at the per-agent limit; unsupported_owner_kind for skills', () => {
    expect(code(base(), [], 50)).toBe('too_many_cases');
    expect(code(base(), [], 49)).toBeNull();
    expect(code({ ...base(), owner_kind: 'skill' })).toBe('unsupported_owner_kind');
  });

  it('returns the first violation in spec order', () => {
    expect(code(base({ name: '', input_diff: 'hello' }))).toBe('name_required');
    expect(code(base({ input_diff: 'hello' }), [], 50)).toBe('invalid_diff');
  });

  describe('worst-case diffs stay under 300 ms CPU', () => {
    const cases: Record<string, string> = {
      'many added lines': ['diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -1,1 +1,50000 @@']
        .concat(Array(33_000).fill('+a'))
        .join('\n')
        .slice(0, 100_000),
      'one unbroken line': 'a'.repeat(100_000),
      'huge hunk header': '+++ b/a.ts\n@@ -1,1 +1,999999999 @@\n+a',
    };
    for (const [label, diff] of Object.entries(cases)) {
      it(label, () => {
        const times: number[] = [];
        for (let i = 0; i < 3; i++) {
          const t0 = process.cpuUsage();
          validateCaseInput(
            base({
              input_diff: diff,
              expected_output: [
                { kind: 'must_find', file: 'a.ts', start_line: 1, end_line: 2_147_483_647 },
              ],
            }),
            [],
            0,
          );
          const t = process.cpuUsage(t0);
          times.push((t.user + t.system) / 1000);
        }
        expect(Math.min(...times)).toBeLessThan(300);
      });
    }
  });
});

describe('slugify / nextFreeName', () => {
  it('slugifies a title to kebab-case', () => {
    expect(slugify('Hardcoded Stripe secret key')).toBe('hardcoded-stripe-secret-key');
    expect(slugify('  --Weird!!  Title__ ')).toBe('weird-title');
    expect(slugify('!!!')).toBe('finding');
    expect(slugify('a'.repeat(200)).length).toBe(80);
  });

  it('adds the next free numeric suffix, case-insensitively', () => {
    expect(nextFreeName('x', [])).toBe('x');
    expect(nextFreeName('x', ['X'])).toBe('x-2');
    expect(nextFreeName('x', ['x', 'x-2'])).toBe('x-3');
  });

  it('keeps the suffixed name within the name limit', () => {
    const b = 'a'.repeat(80);
    expect(nextFreeName(b, [b]).length).toBe(80);
  });
});

describe('fileSectionOf', () => {
  it('returns one file section', () => {
    const s = fileSectionOf(DIFF, 'src/other.ts');
    expect(s.startsWith('diff --git a/src/other.ts')).toBe(true);
    expect(s).toContain('+b');
    expect(s).not.toContain('config.ts');
  });

  it('returns the first file up to the next header', () => {
    const s = fileSectionOf(DIFF, 'src/config.ts');
    expect(s).toContain('+  key: 1,');
    expect(s).not.toContain('other.ts');
  });

  it('returns an empty string for a missing file', () => {
    expect(fileSectionOf(DIFF, 'nope.ts')).toBe('');
  });
});
