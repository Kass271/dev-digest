import { ONBOARDING_LIMITS } from '@devdigest/shared';

const SLOT_TTL_MS = ONBOARDING_LIMITS.LLM_TIMEOUT_MS + ONBOARDING_LIMITS.GENERATING_GRACE_MS;

/**
 * Which repositories are generating, per process (one API instance per DB). A
 * slot expires, so a hung generation can't block its repository for good.
 */
export class GenerationSlots {
  private entries = new Map<string, { token: symbol; startedAt: number }>();

  constructor(private now: () => number = Date.now) {}

  /** A token for the slot, or `null` while another generation holds it. */
  tryAcquire(repoId: string): symbol | null {
    if (this.isActive(repoId)) return null;
    const token = Symbol(repoId);
    this.entries.set(repoId, { token, startedAt: this.now() });
    return token;
  }

  isActive(repoId: string): boolean {
    const entry = this.entries.get(repoId);
    return entry !== undefined && this.now() - entry.startedAt <= SLOT_TTL_MS;
  }

  /** False once the slot expired or was taken over: that result must not be stored. */
  owns(repoId: string, token: symbol): boolean {
    return this.isActive(repoId) && this.entries.get(repoId)?.token === token;
  }

  release(repoId: string, token: symbol): void {
    if (this.entries.get(repoId)?.token === token) this.entries.delete(repoId);
  }
}
