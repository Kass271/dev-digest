import { describe, it, expect, vi } from 'vitest';
import { SmartDiffService, type SmartDiffSource } from '../src/modules/smart-diff/service.js';
import { NotFoundError } from '../src/platform/errors.js';

function fakeSource(over: Partial<SmartDiffSource> = {}) {
  const source = {
    getPull: vi.fn().mockResolvedValue({ id: 'p1' }),
    getPrFiles: vi.fn().mockResolvedValue([]),
    reviewsForPull: vi.fn().mockResolvedValue([]),
    ...over,
  };
  return source;
}

describe('SmartDiffService.forPull', () => {
  it('foreign PR → NotFoundError and no prId-only reads', async () => {
    const source = fakeSource({ getPull: vi.fn().mockResolvedValue(undefined) });
    await expect(new SmartDiffService(source).forPull('w1', 'p1')).rejects.toBeInstanceOf(NotFoundError);
    expect(source.getPull).toHaveBeenCalledWith('w1', 'p1');
    expect(source.getPrFiles).not.toHaveBeenCalled();
    expect(source.reviewsForPull).not.toHaveBeenCalled();
  });

  it('groups 5 roles in order, uses newest review only, excludes dismissed', async () => {
    const source = fakeSource({
      getPrFiles: vi.fn().mockResolvedValue([
        { path: 'pnpm-lock.yaml', additions: 1, deletions: 0 },
        { path: 'package.json', additions: 1, deletions: 0 },
        { path: 'a.test.ts', additions: 1, deletions: 0 },
        { path: 'src/index.ts', additions: 1, deletions: 0 },
        { path: 'src/a.ts', additions: 1, deletions: 0 },
      ]),
      reviewsForPull: vi.fn().mockResolvedValue([
        {
          review: { kind: 'review' },
          findings: [
            { file: 'src/a.ts', startLine: 5, dismissedAt: null },
            { file: 'src/a.ts', startLine: 7, dismissedAt: new Date() },
          ],
        },
        { review: { kind: 'review' }, findings: [{ file: 'src/a.ts', startLine: 99, dismissedAt: null }] },
      ]),
    });
    const res = await new SmartDiffService(source).forPull('w1', 'p1');
    expect(res.groups.map((g) => g.role)).toEqual(['core', 'wiring', 'tests', 'config', 'boilerplate']);
    expect(res.groups[0]!.files[0]!.finding_lines).toEqual([5]);
    expect(res.groups[0]!.files[0]!.pseudocode_summary).toBeNull();
  });

  it('no reviews → empty finding_lines', async () => {
    const source = fakeSource({
      getPrFiles: vi.fn().mockResolvedValue([{ path: 'src/a.ts', additions: 1, deletions: 0 }]),
    });
    const res = await new SmartDiffService(source).forPull('w1', 'p1');
    expect(res.groups.flatMap((g) => g.files).every((f) => f.finding_lines.length === 0)).toBe(true);
  });
});
