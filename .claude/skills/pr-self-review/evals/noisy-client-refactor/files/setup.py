from pathlib import Path
p = Path("client/src/app/repos/[repoId]/pulls/helpers.ts"); s = p.read_text()
s += """
/** Compact line count for the size column tooltip (e.g. 1.2k). */
export function formatLineCount(n: number): string {
  if (n < 1000) return String(n);
  return `${(n / 1000).toFixed(1)}k`;
}
"""
p.write_text(s)
