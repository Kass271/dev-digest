import { MockLLMProvider } from '../../src/adapters/mocks.js';

/** A valid IntentDerivation fixture citing only always-present source ids. */
export const INTENT_FIXTURE = {
  summary: 'Add rate limiting to the public API.',
  type: 'feature',
  in_scope: ['rate limiter middleware'],
  out_of_scope: ['auth changes'],
  acceptance: ['Requests over the limit get 429'],
  evidence: [
    { claim: 'The PR title states rate limiting', tier: 'direct', source_ref: 'pr-title' },
    { claim: 'The description explains the limiter', tier: 'direct', source_ref: 'pr-description' },
    { claim: 'Commits add a limiter', tier: 'inferred', source_ref: 'commits' },
  ],
};

/**
 * The intent classifier's default provider (registry default = openrouter).
 * Existing review integration tests inject this so a developer `.env`
 * OpenRouter key can never trigger a real network call from the intent step.
 */
export function intentMock(structured: unknown = INTENT_FIXTURE) {
  return new MockLLMProvider('openrouter', { structuredBySchema: { IntentDerivation: structured } });
}
