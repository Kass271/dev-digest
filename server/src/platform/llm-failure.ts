/** Content-free classification of a failed structured LLM call, for logs. */

export type LlmFailureReason = 'timeout' | 'invalid_output' | 'llm_error';

/** Provider messages can carry the whole model output; only the start is inspected. */
const MAX_INSPECTED_CHARS = 500;

const TIMEOUT_PATTERN = /time(d)?\s?out|abort/i;
const INVALID_OUTPUT_PATTERN = /schema|valid(ation|ate)|parse|json/i;

export function classifyLlmFailure(err: unknown): LlmFailureReason {
  const name = err instanceof Error ? err.name : '';
  const message = (err instanceof Error ? err.message : String(err)).slice(0, MAX_INSPECTED_CHARS);
  if (name === 'TimeoutError' || TIMEOUT_PATTERN.test(name) || TIMEOUT_PATTERN.test(message)) {
    return 'timeout';
  }
  if (name === 'ZodError' || INVALID_OUTPUT_PATTERN.test(message)) return 'invalid_output';
  return 'llm_error';
}
