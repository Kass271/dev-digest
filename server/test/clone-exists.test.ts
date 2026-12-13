import { describe, it, expect } from 'vitest';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloneExists } from '../src/platform/clone-exists.js';

describe('cloneExists', () => {
  it('is true only for a directory with a git checkout', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dd-clone-'));
    try {
      expect(await cloneExists(join(dir, 'gone'))).toBe(false);
      expect(await cloneExists(dir)).toBe(false);
      await mkdir(join(dir, '.git'));
      expect(await cloneExists(dir)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
