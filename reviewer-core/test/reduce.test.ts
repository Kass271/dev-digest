import { describe, it, expect } from 'vitest';
import type { Finding, Review } from '@devdigest/shared';
import { charsPerFile, reduceReviews, sliceDiff } from '../src/review/reduce.js';
import { MockGitClient } from '../../server/src/adapters/mocks.js';

function finding(id: string): Finding {
  return {
    id,
    severity: 'WARNING',
    category: 'security',
    title: id,
    file: 'src/x.ts',
    start_line: 1,
    end_line: 1,
    rationale: 'because',
  } as Finding;
}

function partial(over: Partial<Review>): Review {
  return { verdict: 'approve', score: 100, summary: '', findings: [], ...over } as Review;
}

describe('reduceReviews', () => {
  it('merges partials: concatenated findings, worst verdict, mean score, joined summaries', () => {
    const out = reduceReviews([
      partial({ verdict: 'approve', score: 90, summary: 'A ok.', findings: [finding('a')] }),
      partial({ verdict: 'request_changes', score: 50, summary: 'B bad.', findings: [finding('b'), finding('c')] }),
      partial({ verdict: 'comment', score: 80, summary: 'C meh.' }),
    ]);
    expect(out.findings.map((f) => f.id)).toEqual(['a', 'b', 'c']);
    expect(out.verdict).toBe('request_changes');
    expect(out.score).toBe(73); // round((90+50+80)/3)
    expect(out.summary).toBe('A ok. B bad. C meh.');
  });

  it('a single partial is returned unchanged', () => {
    const only = partial({ verdict: 'comment', score: 42, summary: 'solo' });
    expect(reduceReviews([only])).toBe(only);
  });

  it('empty input → approve, score 0, no findings, empty summary', () => {
    expect(reduceReviews([])).toEqual({ verdict: 'approve', score: 0, summary: '', findings: [] });
  });

  it('comment outranks approve when no request_changes is present', () => {
    const out = reduceReviews([partial({ verdict: 'approve' }), partial({ verdict: 'comment' })]);
    expect(out.verdict).toBe('comment');
  });

  it('skips empty summaries and rounds the mean score', () => {
    const out = reduceReviews([
      partial({ score: 10, summary: 'x' }),
      partial({ score: 11, summary: '' }),
    ]);
    expect(out.summary).toBe('x');
    expect(out.score).toBe(11); // 10.5 rounds up
  });

  it('does not dedupe identical findings across partials', () => {
    const dup = finding('same');
    expect(reduceReviews([partial({ findings: [dup] }), partial({ findings: [dup] })]).findings).toHaveLength(2);
  });
});

describe('charsPerFile', () => {
  it('matches sliceDiff(diff, path).length for every file, from one pass', async () => {
    const diff = await new MockGitClient().diff();
    const m = charsPerFile(diff);
    expect(diff.files.length).toBeGreaterThan(0);
    for (const f of diff.files) expect(m.get(f.path)).toBe(sliceDiff(diff, f.path).length);
  });
});
