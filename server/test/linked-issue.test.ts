import { describe, expect, it } from 'vitest';
import { linkedIssueNumber } from '../src/platform/linked-issue.js';

describe('linkedIssueNumber', () => {
  it('takes the first #N, with or without a keyword', () => {
    expect(linkedIssueNumber('Fixes #12, see #13')).toBe(12);
    expect(linkedIssueNumber('see#7')).toBe(7);
    expect(linkedIssueNumber('no issue')).toBeNull();
    expect(linkedIssueNumber(null)).toBeNull();
  });

  it('rejects zero and over-long numbers instead of cutting them', () => {
    expect(linkedIssueNumber('#0')).toBeNull();
    expect(linkedIssueNumber('#1234567890')).toBeNull();
  });

  it('is linear on a long adversarial body', () => {
    const started = performance.now();
    linkedIssueNumber(' '.repeat(65_536));
    linkedIssueNumber('#'.repeat(65_536));
    expect(performance.now() - started).toBeLessThan(100);
  });
});
