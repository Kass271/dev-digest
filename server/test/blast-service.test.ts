import { describe, it, expect, vi } from 'vitest';
import { BlastService, type BlastSource } from '../src/modules/blast/service.js';
import { NotFoundError } from '../src/platform/errors.js';

const EMPTY = { changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason: 'no_data' as const };

function make(pull: { id: string; repoId: string } | undefined, files: string[]) {
  const source: BlastSource = {
    getPull: vi.fn().mockResolvedValue(pull),
    getPrFiles: vi.fn().mockResolvedValue(files.map((path) => ({ path }))),
  };
  const repoIntel = { getBlastRadius: vi.fn().mockResolvedValue(EMPTY) };
  return { svc: new BlastService(source, repoIntel), source, repoIntel };
}

describe('BlastService.forPull', () => {
  it('calls getBlastRadius exactly once with the repo id and sorted, unique PR files', async () => {
    const { svc, source, repoIntel } = make({ id: 'p1', repoId: 'r1' }, ['b.ts', 'a.ts', 'b.ts']);
    const r = await svc.forPull('w1', 'p1');
    expect(source.getPull).toHaveBeenCalledWith('w1', 'p1');
    expect(repoIntel.getBlastRadius).toHaveBeenCalledTimes(1);
    expect(repoIntel.getBlastRadius).toHaveBeenCalledWith('r1', ['a.ts', 'b.ts']);
    expect(r).toMatchObject({ degraded: true, reason: 'no_data', downstream: [] });
  });

  it('404 outside the workspace, without touching repo-intel', async () => {
    const { svc, repoIntel, source } = make(undefined, ['a.ts']);
    await expect(svc.forPull('w2', 'p1')).rejects.toBeInstanceOf(NotFoundError);
    expect(source.getPrFiles).not.toHaveBeenCalled();
    expect(repoIntel.getBlastRadius).not.toHaveBeenCalled();
  });
});
