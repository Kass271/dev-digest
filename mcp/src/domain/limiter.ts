import { MAX_RUN_STARTS, RUN_START_WINDOW_MS } from './constants.js';

/**
 * Sliding-window limiter that counts review RUNS started, not tool calls
 * (plan C-3): `agent:"all"` with N enabled agents records N. Per process.
 */
export class RunStartLimiter {
  private starts: number[] = [];

  constructor(
    readonly max: number = MAX_RUN_STARTS,
    readonly windowMs: number = RUN_START_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {}

  /** Runs started inside the current window. */
  count(): number {
    this.prune();
    return this.starts.length;
  }

  canStart(n: number): boolean {
    return this.count() + n <= this.max;
  }

  /**
   * Check and record in one synchronous step (no await in between), so parallel
   * calls on different PRs cannot all pass the check before any of them records.
   */
  tryStart(n: number): boolean {
    if (!this.canStart(n)) return false;
    this.record(n);
    return true;
  }

  /** Give back the `k` most recent starts (a reservation whose runs were never started). */
  release(k: number): void {
    if (k > 0) this.starts.splice(Math.max(0, this.starts.length - k));
  }

  record(n: number): void {
    const t = this.now();
    for (let i = 0; i < n; i++) this.starts.push(t);
  }

  /** Milliseconds until `n` more runs would fit (0 if they fit now). */
  retryAfterMs(n: number): number {
    this.prune();
    const excess = this.starts.length + n - this.max;
    if (excess <= 0) return 0;
    if (n > this.max) return this.windowMs; // can never fit in one call; report a full window
    const oldestThatMustExpire = this.starts[excess - 1] ?? this.now();
    return Math.max(0, oldestThatMustExpire + this.windowMs - this.now());
  }

  private prune(): void {
    const cutoff = this.now() - this.windowMs;
    this.starts = this.starts.filter((t) => t > cutoff);
  }
}
