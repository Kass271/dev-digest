/**
 * Text hygiene for untrusted strings (AI output, PR titles, repo content) that
 * reach the model. A leaf module: it imports nothing, so `errors.ts` can use it too.
 */

// C0 controls except \t and \n, DEL, bidi controls ("trojan source") and zero-width characters.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

export function sanitizeText(s: string, opts: { singleLine?: boolean } = {}): string {
  const clean = s.replace(UNSAFE_CHARS, '');
  return (opts.singleLine ? clean.replace(/\s+/g, ' ') : clean).trim();
}

export function cut(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}
