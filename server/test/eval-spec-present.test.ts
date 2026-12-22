import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SPEC = resolve(__dirname, '../../specs/eval-pipeline.md');

describe('eval-pipeline spec', () => {
  it('is present and approved', () => {
    expect(existsSync(SPEC)).toBe(true);
    expect(readFileSync(SPEC, 'utf8')).toMatch(/^status: approved$/m);
  });
});
