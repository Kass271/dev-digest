/** `slice(0, max)` that never leaves half of a surrogate pair (jsonb rejects one). */
export function cutChars(s: string, max: number): string {
  const out = s.slice(0, Math.max(0, max));
  const last = out.charCodeAt(out.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? out.slice(0, -1) : out;
}
