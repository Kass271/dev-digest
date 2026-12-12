/**
 * In-process async mutex keyed by PR uuid (plan C-3). `run_agent_on_pr` holds
 * it around check-active + POST, so two parallel calls on one PR give one POST.
 * Different keys never wait for each other. Per process only (plan R15).
 */
export class KeyedLock {
  private readonly tails = new Map<string, Promise<void>>();

  async run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => mine);
    this.tails.set(key, tail);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      // Drop the entry when nobody queued behind us, so the map does not grow.
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }

  /** Keys currently held or queued (tests). */
  get size(): number {
    return this.tails.size;
  }
}
