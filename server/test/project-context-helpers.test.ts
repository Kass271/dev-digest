import { describe, it, expect } from 'vitest';
import {
  briefDocumentOrder,
  comparePaths,
  effectiveContexts,
  isMarkdownPath,
  limitList,
  pathError,
  sizeOf,
  sourceLabel,
  usedByCounts,
} from '../src/modules/project-context/helpers.js';

describe('project-context helpers', () => {
  it('sorts by code units, so README.MD comes before docs/a.md', () => {
    expect(['docs/a.md', 'README.MD'].sort(comparePaths)).toEqual(['README.MD', 'docs/a.md']);
  });

  it('matches .md in any case', () => {
    expect(['a.md', 'b.MD', 'c.mdx', 'md'].filter(isMarkdownPath)).toEqual(['a.md', 'b.MD']);
  });

  it.each(['../secret.md', '/etc/x.md', 'src/x.ts', 'docs/a\0.md', 'docs/../a.md'])(
    'rejects the path %j',
    (path) => expect(pathError(path)).toBe('invalid_path'),
  );

  it('accepts dots that are not a ".." segment', () => {
    expect(pathError('docs/a..b.md')).toBeNull();
  });

  it.each([
    ['docs/specs/a.md', 'specs'],
    ['server/Specs/b.md', 'specs'],
    ['docs/c.md', 'docs'],
    ['insights/d.md', 'insights'],
    ['x/Insights/Docs/e.md', 'docs'],
    ['README.md', null],
    ['server/Insights.md', null],
  ])('labels %s as %s', (path, label) => expect(sourceLabel(path)).toBe(label));

  it('caps the listing at 5,000 and says so', () => {
    const paths = Array.from({ length: 5001 }, (_, i) => `d/${i}.md`);
    const capped = limitList(paths);
    expect(capped.paths).toHaveLength(5000);
    expect(capped.truncated).toBe(true);
    expect(limitList(paths.slice(0, 5000)).truncated).toBe(false);
  });

  // A: direct. B: enabled skill S. C: disabled skill T (no link). E: direct and S.
  // D is attached only in another repository, so the caller passes no row for it.
  const effective = effectiveContexts({
    agentOwn: new Map([
      ['A', ['docs/a.md']],
      ['E', ['docs/a.md']],
    ]),
    skillOwn: new Map([
      ['S', ['docs/a.md']],
      ['T', ['docs/a.md']],
    ]),
    links: [
      { agentId: 'B', skillId: 'S', skillName: 's' },
      { agentId: 'E', skillId: 'S', skillName: 's' },
    ],
  });

  it('counts each agent once, over direct and enabled-skill attachments', () => {
    expect(usedByCounts(effective).get('docs/a.md')).toBe(3);
  });

  it('keeps one entry with both origins', () => {
    expect([...effective.get('E')!]).toEqual([['docs/a.md', { viaAgent: true, viaSkills: ['s'] }]]);
    expect(effective.has('C')).toBe(false);
  });

  it('sizes only current readable documents', () => {
    const chars = new Map<string, number | null>([
      ['a.md', 10],
      ['huge.md', null],
    ]);
    expect(sizeOf(['a.md', 'huge.md', 'gone.md'], chars)).toEqual({ chars: 10, count: 1 });
  });
});

describe('briefDocumentOrder', () => {
  const skills = [
    { id: 'U', name: 'unused', paths: ['docs/z.md', 'docs/b.md'] },
    { id: 'S', name: 'rubric', paths: ['Specs/a.md', 'docs/c.md'] },
  ];
  const links = [{ agentId: 'A', skillId: 'S', skillName: 'rubric' }];
  const order = (agentOwn: Map<string, string[]>, agents: { id: string; name: string }[]) =>
    briefDocumentOrder(
      agents,
      effectiveContexts({
        agentOwn,
        skillOwn: new Map(skills.map((s) => [s.id, s.paths])),
        links,
      }),
      skills,
      new Set(links.map((l) => l.skillId)),
    );

  it('takes own, then linked skills, then unreached skills (brief AC-22)', () => {
    expect(order(new Map([['A', ['docs/b.md']]]), [{ id: 'A', name: 'a' }])).toEqual([
      'docs/b.md',
      'Specs/a.md',
      'docs/c.md',
      'docs/z.md',
    ]);
  });

  it('orders agents by name then id, and a path keeps its first position', () => {
    const agentOwn = new Map([
      ['1', ['docs/last.md', 'docs/c.md']],
      ['3', ['docs/third.md']],
      ['2', ['docs/second.md', 'docs/last.md']],
    ]);
    const agents = [
      { id: '1', name: 'zed' },
      { id: '3', name: 'abe' },
      { id: '2', name: 'abe' },
    ];
    expect(order(agentOwn, agents)).toEqual([
      'docs/second.md',
      'docs/last.md',
      'docs/third.md',
      'docs/c.md',
      // S is linked to agent A only, which is not listed here; it counts as reached.
      'docs/z.md',
      'docs/b.md',
    ]);
  });
});
