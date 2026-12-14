/**
 * Which subjects (a repository, a PR) are generating, per process (one API
 * instance per DB). A slot expires after `ttlMs`, so a hung generation can't
 * block its subject for good.
 */
export class GenerationSlots {
  private entries = new Map<string, { token: symbol; startedAt: number }>();

  constructor(
    private ttlMs: number,
    private now: () => number = Date.now,
  ) {}

  /** A token for the slot, or `null` while another generation holds it. */
  tryAcquire(key: string): symbol | null {
    if (this.isActive(key)) return null;
    const token = Symbol(key);
    this.entries.set(key, { token, startedAt: this.now() });
    return token;
  }

  isActive(key: string): boolean {
    const entry = this.entries.get(key);
    return entry !== undefined && this.now() - entry.startedAt <= this.ttlMs;
  }

  /** False once the slot expired or was taken over: that result must not be stored. */
  owns(key: string, token: symbol): boolean {
    return this.isActive(key) && this.entries.get(key)?.token === token;
  }

  release(key: string, token: symbol): void {
    if (this.entries.get(key)?.token === token) this.entries.delete(key);
  }
}
