import { describe, it, expect } from 'vitest';
import { GenerationSlots } from '../src/platform/generation-slots.js';

describe('GenerationSlots', () => {
  it('holds one slot per key until release or until ttlMs passes', () => {
    let now = 0;
    const slots = new GenerationSlots(1_000, () => now);
    const first = slots.tryAcquire('a')!;
    expect(slots.tryAcquire('a')).toBeNull();
    expect(slots.tryAcquire('b')).not.toBeNull();
    now = 1_000;
    expect(slots.owns('a', first)).toBe(true);
    now = 1_001;
    expect(slots.isActive('a')).toBe(false);
    const second = slots.tryAcquire('a')!;
    expect(slots.owns('a', first)).toBe(false);
    slots.release('a', first);
    expect(slots.owns('a', second)).toBe(true);
    slots.release('a', second);
    expect(slots.isActive('a')).toBe(false);
  });
});
