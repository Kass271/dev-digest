import { describe, it, expect } from 'vitest';
import { BRIEF_LIMITS, type BlastResponse, type SmartDiffRole } from '@devdigest/shared';
import {
  callerLinesByFile,
  changedRanges,
  clampBrief,
  groundFocus,
  groundRisks,
  groundingSet,
  missingInputs,
  normalizePath,
  orderDiffFiles,
  parseFileRef,
  snapLine,
} from '../src/modules/brief/helpers.js';

const PR_PATHS = ['src/middleware/ratelimit.ts', 'src/config.ts', 'src/api/users.ts'];
const BLAST: BlastResponse = {
  changed_symbols: [{ name: 'rateLimit', file: 'src/middleware/ratelimit.ts', kind: 'function' }],
  downstream: [
    {
      symbol: 'rateLimit',
      callers: [
        { name: 'hook', file: 'src/api/public/webhooks.ts', line: 45 },
        { name: 'boot', file: 'src/server.ts', line: 88 },
      ],
      endpoints_affected: [],
      crons_affected: [],
    },
  ],
  summary: '1 symbol, 2 callers',
  impacted_endpoints: ['POST /webhooks'],
  degraded: false,
  reason: null,
};
const risk = (...file_refs: string[]) => ({
  kind: 'security',
  title: 't',
  explanation: 'e',
  severity: 'high' as const,
  file_refs,
});
const focus = (file: string, line: number, reason = 'r') => ({ file, line, reason });
const within100ms = (fn: () => unknown) => {
  const started = performance.now();
  fn();
  expect(performance.now() - started).toBeLessThan(100);
};

describe('changedRanges', () => {
  it('reads new-side ranges from hunk headers only', () => {
    const patch = [
      '@@ -0,0 +24,32 @@',
      '+HUNK_BODY_7f3 @@ -1 +999 @@',
      '@@ -5 +7 @@ fn()',
      '@@ -9,3 +8,0 @@',
    ].join('\n');
    expect(changedRanges(patch)).toEqual([
      { start: 24, end: 55 },
      { start: 7, end: 7 },
    ]);
    expect(changedRanges(null)).toEqual([]);
  });

  it('handles a 2 MB patch with 50,000 headers quickly', () => {
    const patch = `@@ -1,2 +3,4 @@ ${'x'.repeat(23)}\n`.repeat(50_000);
    expect(patch.length).toBeGreaterThan(1_900_000);
    within100ms(() => expect(changedRanges(patch)).toHaveLength(50_000));
  });
});

describe('paths and file refs', () => {
  const set = new Set(['src/a.ts', 'b/real.ts']);

  it('normalises prefixes and requires an exact member', () => {
    for (const raw of [' ./src/a.ts ', '/src/a.ts', 'a/src/a.ts', 'b/src/a.ts']) {
      expect(normalizePath(raw, set)).toBe('src/a.ts');
    }
    expect(normalizePath('b/real.ts', set)).toBe('b/real.ts');
    expect(normalizePath('SRC/a.ts', set)).toBeNull();
    expect(normalizePath('/etc/passwd', set)).toBeNull();
  });

  it('parses lines and ranges and rejects bad ones', () => {
    expect(parseFileRef('src/a.ts')).toEqual({ path: 'src/a.ts' });
    expect(parseFileRef('src/a.ts:3')).toEqual({ path: 'src/a.ts', start: 3 });
    expect(parseFileRef('src/a.ts:3-9')).toEqual({ path: 'src/a.ts', start: 3, end: 9 });
    expect(parseFileRef('src/a.ts:0')).toBeNull();
    expect(parseFileRef('src/a.ts:9-3')).toBeNull();
    expect(parseFileRef('')).toBeNull();
  });

  it('is quick on a 10,000-char ref', () => {
    within100ms(() => {
      for (const ref of ['1:'.repeat(5_000), `${'x'.repeat(10_000)}:1`]) {
        parseFileRef(ref);
        normalizePath(ref, set);
      }
    });
  });
});

describe('grounding', () => {
  it('lists a repeated file ref once and counts only ungrounded refs', () => {
    const risks = groundRisks(
      [risk('src/config.ts:12', './src/config.ts:12', 'src/config.ts', 'src/ghost.ts')],
      groundingSet(PR_PATHS, BLAST),
    );
    expect(risks.risks).toEqual([risk('src/config.ts:12', 'src/config.ts')]);
    expect([risks.droppedRisks, risks.droppedFileRefs]).toEqual([0, 1]);
  });

  it('drops ungrounded refs, risks and focus items and counts them (AC-3)', () => {
    const set = groundingSet(PR_PATHS, BLAST);
    const risks = groundRisks(
      [risk('./src/middleware/ratelimit.ts:12-18', 'src/ghost.ts'), risk('lib/none.ts')],
      set,
    );
    expect(risks.risks).toEqual([risk('src/middleware/ratelimit.ts:12-18')]);
    expect([risks.droppedRisks, risks.droppedFileRefs]).toEqual([1, 2]);

    const items = groundFocus(
      [focus('src/ghost.ts', 3), focus('src/server.ts', 88), focus('b/src/config.ts', 12)],
      set,
    );
    expect(items.items).toEqual([focus('src/server.ts', 88), focus('src/config.ts', 12)]);
    expect(items.dropped).toBe(1);
  });

  it('leaves blast files out when blast is missing (AC-4)', () => {
    const off = { ...BLAST, degraded: true, reason: 'flag_off' as const };
    expect(groundingSet(PR_PATHS, off).has('src/server.ts')).toBe(false);
    expect(groundingSet(PR_PATHS, null).has('src/server.ts')).toBe(false);
    const partial = { ...BLAST, degraded: true, reason: 'index_partial' as const };
    expect(groundingSet(PR_PATHS, partial).has('src/server.ts')).toBe(true);
    expect(callerLinesByFile(off).size).toBe(0);
  });
});

describe('snapLine', () => {
  const ranges = new Map([
    ['src/config.ts', [{ start: 10, end: 15 }]],
    ['src/api/users.ts', [{ start: 44, end: 52 }, { start: 90, end: 95 }]],
    ['src/nopatch.ts', []],
  ]);
  const context = {
    ranges,
    findingLines: new Map([['src/config.ts', [200]]]),
    callerLines: callerLinesByFile(BLAST),
  };

  it('keeps known lines and moves the others (AC-16)', () => {
    expect(snapLine('src/config.ts', 400, context)).toBe(10);
    expect(snapLine('src/config.ts', 12, context)).toBe(12);
    expect(snapLine('src/config.ts', 200, context)).toBe(200);
    expect(snapLine('src/api/users.ts', 80, context)).toBe(90);
    expect(snapLine('src/server.ts', 5, context)).toBe(88);
  });

  it('keeps the line, at least 1, when the file has no known lines', () => {
    expect(snapLine('src/nopatch.ts', 400, context)).toBe(400);
    expect(snapLine('src/nopatch.ts', -2, context)).toBe(1);
  });
});

describe('clampBrief', () => {
  it('caps lists and texts, keeping the model order (AC-17)', () => {
    const out = clampBrief({
      summary: 's'.repeat(900),
      risks: Array.from({ length: 12 }, (_, i) => ({
        ...risk('a', 'b', 'c', 'd'),
        title: `${i}-${'t'.repeat(200)}`,
        explanation: 'e'.repeat(900),
      })),
      review_focus: [
        focus('a', 1, '  '),
        ...Array.from({ length: 10 }, (_, i) => focus('a', i + 1, 'r'.repeat(300))),
      ],
    });
    expect(out.summary).toHaveLength(BRIEF_LIMITS.SUMMARY_MAX_CHARS);
    expect(out.summary.endsWith('…')).toBe(true);
    expect(out.risks.map((r) => r.title.split('-')[0])).toEqual(['0', '1', '2', '3', '4', '5', '6', '7']);
    expect(out.risks[0]!.title).toHaveLength(BRIEF_LIMITS.RISK_TITLE_MAX_CHARS);
    expect(out.risks[0]!.explanation).toHaveLength(BRIEF_LIMITS.RISK_EXPLANATION_MAX_CHARS);
    expect(out.risks[0]!.file_refs).toEqual(['a', 'b', 'c']);
    expect(out.review_focus.map((f) => f.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(out.review_focus[0]!.reason).toHaveLength(BRIEF_LIMITS.FOCUS_REASON_MAX_CHARS);
  });
});

describe('orderDiffFiles', () => {
  it('orders by role, then changed lines, then path', () => {
    const file = (path: string, additions: number) => ({ path, additions, deletions: 0 });
    const roles = new Map<string, SmartDiffRole>([
      ['t.test.ts', 'tests'],
      ['b.ts', 'core'],
      ['a.ts', 'core'],
      ['big.ts', 'core'],
    ]);
    const ordered = orderDiffFiles(
      [file('none', 99), file('t.test.ts', 50), file('b.ts', 1), file('a.ts', 1), file('big.ts', 9)],
      roles,
    );
    expect(ordered.map((f) => f.path)).toEqual(['big.ts', 'a.ts', 'b.ts', 't.test.ts', 'none']);
  });
});

describe('missingInputs', () => {
  it('names every absent fact (FR-010)', () => {
    expect(
      missingInputs({
        hasIntent: false,
        blast: null,
        description: '  ',
        linkedIssue: { number: 12, fetched: false },
        specsSent: 0,
      }),
    ).toEqual(['intent', 'blast', 'description', 'linked_issue', 'specs']);
    expect(
      missingInputs({
        hasIntent: true,
        blast: BLAST,
        description: 'd',
        linkedIssue: { number: null, fetched: false },
        specsSent: 1,
      }),
    ).toEqual([]);
  });
});
