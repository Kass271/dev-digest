import { describe, it, expect } from 'vitest';
import { buildConventionsSkillBody, clampConfidence, isGrounded, normalizeWs } from '../src/modules/conventions/helpers.js';

describe('conventions helpers', () => {
  const files = new Map([['src/a.ts', 'const x = await load(id);\nif (!x)\n  throw new Error("missing");']]);
  it('isGrounded: path must be read and snippet must occur (whitespace-insensitive)', () => {
    expect(isGrounded({ evidence_path: 'src/a.ts', evidence_snippet: 'if (!x) throw new Error("missing");' }, files)).toBe(true);
    expect(isGrounded({ evidence_path: 'src/b.ts', evidence_snippet: 'const x' }, files)).toBe(false);
    expect(isGrounded({ evidence_path: 'src/a.ts', evidence_snippet: 'not there' }, files)).toBe(false);
    expect(isGrounded({ evidence_path: 'src/a.ts', evidence_snippet: '   ' }, files)).toBe(false);
  });
  it('clampConfidence keeps 0..1 and maps NaN to 0', () => {
    expect([clampConfidence(1.4), clampConfidence(-1), clampConfidence(NaN), clampConfidence(0.5)]).toEqual([1, 0, 0, 0.5]);
  });
  it('normalizeWs collapses whitespace', () => {
    expect(normalizeWs('  a \n\t b ')).toBe('a b');
  });
  it('skill body groups rules by repo with evidence', () => {
    const body = buildConventionsSkillBody([{ repo: 'acme/api', rules: [{ rule: 'Use await.', evidencePath: 'src/a.ts' }] }]);
    expect(body).toContain('## acme/api');
    expect(body).toContain('- Use await. (evidence: `src/a.ts`)');
  });
});
