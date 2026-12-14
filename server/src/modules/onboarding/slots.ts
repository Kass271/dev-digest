import { ONBOARDING_LIMITS } from '@devdigest/shared';
import { GenerationSlots as PlatformSlots } from '../../platform/generation-slots.js';

const SLOT_TTL_MS = ONBOARDING_LIMITS.LLM_TIMEOUT_MS + ONBOARDING_LIMITS.GENERATING_GRACE_MS;

/** The shared generation slots with the onboarding expiry window. */
export class GenerationSlots extends PlatformSlots {
  constructor(now: () => number = Date.now) {
    super(SLOT_TTL_MS, now);
  }
}
