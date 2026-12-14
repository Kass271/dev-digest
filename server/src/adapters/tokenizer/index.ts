/**
 * tokenizer adapter — token counter for the repo-map budget search (T3).
 *
 * The repo-map renderer (pipeline/repo-map.ts) binary-searches the largest set
 * of symbols that fits a token budget; that loop calls `count()` ≤ ~13 times.
 *
 * Default impl: js-tiktoken `cl100k_base` (pure-JS, no natives). The encoder is
 * lazy-initialised (loading the BPE ranks is the heavy part) and any failure
 * falls back to the `ceil(chars / 4)` heuristic — the renderer must never throw.
 *
 * Scope: in-process, ONLY under modules/repo-intel. Swappable in tests via a
 * mock counter (ContainerOverrides.tokenizer).
 */
import { getEncoding, type Tiktoken } from 'js-tiktoken';

export interface Tokenizer {
  count(text: string): number;
}

/** Heuristic fallback used before/instead of a real encoder. */
export function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * BPE merging is quadratic in the length of an unbroken run, so text is encoded
 * in slices of at most this many chars to keep `count()` linear.
 */
const MAX_SLICE_CHARS = 200;

const isSpace = (c: string): boolean => /\s/.test(c);
const isNewline = (c: string): boolean => c === '\n' || c === '\r';

/** True where the encoder splits anyway, so cutting there keeps the count. */
function isTokenBoundary(text: string, i: number): boolean {
  const prev = text[i - 1]!;
  const next = text[i]!;
  if (isNewline(prev)) return !isNewline(next);
  return next === ' ' && !isSpace(prev) && !isSpace(text[i + 1] ?? ' ');
}

/** End of the slice starting at `start`; hard-cuts only when there is no boundary. */
function sliceEnd(text: string, start: number): number {
  const max = start + MAX_SLICE_CHARS;
  if (max >= text.length) return text.length;
  for (let i = max; i > start; i--) {
    if (isTokenBoundary(text, i)) return i;
  }
  // Keep a surrogate pair together.
  const last = text.charCodeAt(max - 1);
  return last >= 0xd800 && last <= 0xdbff ? max - 1 : max;
}

export class TiktokenTokenizer implements Tokenizer {
  private enc?: Tiktoken;
  private broken = false;

  count(text: string): number {
    if (this.broken) return approxTokens(text);
    try {
      this.enc ??= getEncoding('cl100k_base');
      let total = 0;
      for (let start = 0, end = 0; start < text.length; start = end) {
        end = sliceEnd(text, start);
        // Text such as `<|endoftext|>` is counted as ordinary text, never rejected.
        total += this.enc.encode(text.slice(start, end), [], []).length;
      }
      return total;
    } catch {
      // BPE load failed once — don't retry per call; stick to the heuristic.
      this.broken = true;
      return approxTokens(text);
    }
  }
}
