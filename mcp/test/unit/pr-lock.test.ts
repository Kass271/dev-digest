import { describe, expect, it } from 'vitest';
import { KeyedLock } from '../../src/domain/pr-lock.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('KeyedLock', () => {
  it('serialises work on the same key', async () => {
    const lock = new KeyedLock();
    const log: string[] = [];
    let releaseFirst!: () => void;
    const first = lock.run('pr', async () => {
      log.push('a:start');
      await new Promise<void>((r) => (releaseFirst = r));
      log.push('a:end');
    });
    const second = lock.run('pr', async () => {
      log.push('b:start');
    });
    await tick();
    expect(log).toEqual(['a:start']);
    releaseFirst();
    await Promise.all([first, second]);
    expect(log).toEqual(['a:start', 'a:end', 'b:start']);
  });

  it('does not block different keys', async () => {
    const lock = new KeyedLock();
    const log: string[] = [];
    let release!: () => void;
    const slow = lock.run('pr-1', () => new Promise<void>((r) => (release = r)));
    await lock.run('pr-2', async () => {
      log.push('pr-2 ran');
    });
    expect(log).toEqual(['pr-2 ran']);
    release();
    await slow;
  });

  it('releases on error and forgets idle keys', async () => {
    const lock = new KeyedLock();
    await expect(lock.run('pr', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(lock.run('pr', async () => 'next')).resolves.toBe('next');
    expect(lock.size).toBe(0);
  });
});
