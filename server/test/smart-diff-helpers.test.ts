import { describe, it, expect } from 'vitest';
import type { SmartDiffRole } from '@devdigest/shared';
import {
  buildSmartDiff,
  classifyFile,
  latestReviewFindings,
  splitSuggestion,
  type ClassifiedFile,
} from '../src/modules/smart-diff/helpers.js';

const CASES: [string, SmartDiffRole][] = [
  // boilerplate
  ['pnpm-lock.yaml', 'boilerplate'],
  ['client/package-lock.json', 'boilerplate'],
  ['server/src/db/migrations/meta/0010_snapshot.json', 'boilerplate'],
  ['server/src/db/migrations/meta/_journal.json', 'boilerplate'],
  ['client/messages/en/prReview.json', 'boilerplate'],
  ['client/src/vendor/ui/kit/Checkbox.tsx', 'boilerplate'],
  ['client/src/types/api.d.ts', 'boilerplate'],
  ['src/foo.generated.ts', 'boilerplate'],
  ['docs/readme.md', 'boilerplate'],
  ['LICENSE', 'boilerplate'],
  ['client/public/logo.png', 'boilerplate'],
  ['client/dist/app.js', 'boilerplate'],
  // tests
  ['server/test/x.test.ts', 'tests'],
  ['e2e/specs/05.flow.json', 'tests'],
  ['client/src/a/B.spec.tsx', 'tests'],
  ['server/test/fixtures/data.ts', 'tests'],
  ['src/__mocks__/foo.ts', 'tests'],
  // config
  ['.github/workflows/ci.yml', 'config'],
  ['server/src/db/migrations/0010_safe_doctor_spectrum.sql', 'config'],
  ['package.json', 'config'],
  ['server/tsconfig.build.json', 'config'],
  ['client/next.config.mjs', 'config'],
  ['docker-compose.dev.yml', 'config'],
  ['server/.env.example', 'config'],
  ['.claude/settings.json', 'config'],
  ['Dockerfile', 'config'],
  // wiring
  ['server/src/modules/index.ts', 'wiring'],
  ['server/src/platform/container.ts', 'wiring'],
  ['client/src/vendor/shared/index.ts', 'wiring'],
  ['client/src/app/page.tsx', 'wiring'],
  ['client/src/lib/hooks/reviews.ts', 'wiring'],
  ['client/src/lib/api.ts', 'wiring'],
  ['server/src/modules/intent/routes.ts', 'wiring'],
  // core
  ['server/src/modules/smart-diff/service.ts', 'core'],
  ['server/src/vendor/shared/contracts/brief.ts', 'core'],
  ['client/src/components/Button.tsx', 'core'],
  ['./server/src/db/schema.ts', 'core'],
  // precedence conflicts
  ['e2e/README.md', 'boilerplate'],
  ['e2e/package.json', 'tests'],
  ['client/vitest.config.ts', 'config'],
  ['src/__tests__/index.ts', 'tests'],
  ['src/dist/index.ts', 'boilerplate'],
  ['client/messages/en/a.test.json', 'boilerplate'],
];

describe('classifyFile', () => {
  it.each(CASES)('%s -> %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });

  it('is deterministic', () => {
    expect(classifyFile('a/b.ts')).toBe(classifyFile('a/b.ts'));
  });
});

const dismissed = new Date();

describe('latestReviewFindings', () => {
  it('skips summary and older reviews, drops dismissed', () => {
    const out = latestReviewFindings([
      { review: { kind: 'summary' }, findings: [{ file: 's', startLine: 1, dismissedAt: null }] },
      {
        review: { kind: 'review' },
        findings: [
          { file: 'a', startLine: 3, dismissedAt: null },
          { file: 'b', startLine: 4, dismissedAt: dismissed },
        ],
      },
      { review: { kind: 'review' }, findings: [{ file: 'old', startLine: 9, dismissedAt: null }] },
    ]);
    expect(out).toEqual([{ file: 'a', startLine: 3 }]);
  });
  it('returns [] without a review', () => {
    expect(latestReviewFindings([{ review: { kind: 'summary' }, findings: [] }])).toEqual([]);
    expect(latestReviewFindings([])).toEqual([]);
  });
});

const f = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions });

describe('buildSmartDiff', () => {
  const files = [
    f('pnpm-lock.yaml'),
    f('server/z.ts'),
    f('server/a.ts'),
    f('server/a.test.ts'),
    f('package.json'),
    f('server/src/modules/index.ts'),
  ];
  const d = buildSmartDiff(files, [
    { file: 'server/a.ts', startLine: 9 },
    { file: 'server/a.ts', startLine: 2 },
    { file: 'server/a.ts', startLine: 9 },
  ]);
  it('orders groups by role, omits empty, sorts files', () => {
    expect(d.groups.map((g) => g.role)).toEqual(['core', 'wiring', 'tests', 'config', 'boilerplate']);
    expect(d.groups[0]!.files.map((x) => x.path)).toEqual(['server/a.ts', 'server/z.ts']);
    expect(buildSmartDiff([f('a.test.ts')], []).groups.map((g) => g.role)).toEqual(['tests']);
  });
  it('dedupes and sorts finding_lines; summary null', () => {
    expect(d.groups[0]!.files[0]!.finding_lines).toEqual([2, 9]);
    expect(d.groups[0]!.files[1]!.finding_lines).toEqual([]);
    expect(d.groups[0]!.files[0]!.pseudocode_summary).toBeNull();
  });
});

const c = (path: string, role: SmartDiffRole, additions: number, deletions = 0): ClassifiedFile => ({
  path,
  role,
  additions,
  deletions,
});

describe('splitSuggestion', () => {
  it('400 is not too big, 401 is', () => {
    expect(splitSuggestion([c('a/x.ts', 'core', 400)]).too_big).toBe(false);
    expect(splitSuggestion([c('a/x.ts', 'core', 300), c('b/y.ts', 'core', 101)]).too_big).toBe(true);
  });
  it('empty splits when not too big', () => {
    expect(splitSuggestion([c('a/x.ts', 'core', 10), c('b/y.ts', 'core', 10)]).proposed_splits).toEqual([]);
  });
  it('excludes boilerplate from the total', () => {
    const s = splitSuggestion([c('a/x.ts', 'core', 100), c('pnpm-lock.yaml', 'boilerplate', 5000)]);
    expect(s).toEqual({ too_big: false, total_lines: 100, proposed_splits: [] });
  });
  it('counts deletions and groups by top-level dir, root for root files', () => {
    const s = splitSuggestion([
      c('server/b.ts', 'core', 100, 100),
      c('server/a.ts', 'core', 100),
      c('client/z.ts', 'core', 100),
      c('Makefile', 'core', 1),
    ]);
    expect(s.total_lines).toBe(401);
    expect(s.proposed_splits).toEqual([
      { name: 'client', files: ['client/z.ts'] },
      { name: 'root', files: ['Makefile'] },
      { name: 'server', files: ['server/a.ts', 'server/b.ts'] },
    ]);
  });
  it('falls back to role grouping when one top-level dir', () => {
    const s = splitSuggestion([c('src/a.ts', 'core', 300), c('src/a.test.ts', 'tests', 200)]);
    expect(s.proposed_splits).toEqual([
      { name: 'core', files: ['src/a.ts'] },
      { name: 'tests', files: ['src/a.test.ts'] },
    ]);
  });
  it('returns [] when fewer than 2 groups either way', () => {
    expect(splitSuggestion([c('src/a.ts', 'core', 500)]).proposed_splits).toEqual([]);
  });
});
