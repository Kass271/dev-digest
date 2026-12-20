import { access } from 'node:fs/promises';
import { join } from 'node:path';

/** False when there is no git checkout at `clonePath`; other fs errors surface. */
export async function cloneExists(clonePath: string): Promise<boolean> {
  try {
    await access(join(clonePath, '.git'));
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}
