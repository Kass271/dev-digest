import { describe, expect, it } from 'vitest';
import { RunStartLimiter } from '../../src/domain/limiter.js';

function limiter(max = 10, windowMs = 600_000) {
  let t = 0;
  return { l: new RunStartLimiter(max, windowMs, () => t), advance: (ms: number) => (t += ms) };
}

describe('RunStartLimiter (counts runs, not calls)', () => {
  it('records N starts for one call', () => {
    const { l } = limiter();
    l.record(3);
    expect(l.count()).toBe(3);
  });

  it('allows up to the max and refuses a call that would exceed it', () => {
    const { l } = limiter(10);
    l.record(3);
    l.record(3);
    l.record(3);
    expect(l.canStart(1)).toBe(true);
    expect(l.canStart(3)).toBe(false); // 9 + 3 = 12 > 10
  });

  it('frees capacity as starts leave the window', () => {
    const { l, advance } = limiter(10, 600_000);
    l.record(5);
    advance(300_000);
    l.record(5);
    expect(l.canStart(1)).toBe(false);
    expect(l.retryAfterMs(1)).toBe(300_000);
    advance(300_001);
    expect(l.count()).toBe(5);
    expect(l.canStart(5)).toBe(true);
  });

  it('retryAfterMs is 0 when it fits and a full window when n alone exceeds max', () => {
    const { l } = limiter(10);
    expect(l.retryAfterMs(4)).toBe(0);
    expect(l.retryAfterMs(11)).toBe(600_000);
  });

  it('tryStart checks and records in one step; a refused call records nothing', () => {
    const { l } = limiter(10);
    expect(l.tryStart(9)).not.toBeNull();
    expect(l.count()).toBe(9);
    expect(l.tryStart(2)).toBeNull();
    expect(l.count()).toBe(9);
    expect(l.tryStart(1)).not.toBeNull();
    expect(l.count()).toBe(10);
  });

  it("release removes only its own reservation, not a newer one's", () => {
    const { l, advance } = limiter(10, 600_000);
    const a = l.tryStart(3) as number; // t = 0
    advance(500_000);
    const b = l.tryStart(2) as number; // t = 500 s, another call
    l.release(3, a); // a's POST was refused
    expect(l.count()).toBe(2);
    advance(200_000); // t = 700 s: a's entries would have expired by now anyway, b's must still count
    expect(l.count()).toBe(2);
    l.release(5, b); // never more than the reservation holds
    expect(l.count()).toBe(0);
  });
});
