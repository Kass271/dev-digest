/**
 * Deterministic scorer — no model. Fraction of expected substrings present in the output.
 * Use as a cheap first tier: don't pay the judge for what a substring settles.
 */

export function patternMatch(output: string, expected: string[]): number {
  if (expected.length === 0) return 1;
  const low = output.toLowerCase();
  return expected.filter((e) => low.includes(e.toLowerCase())).length / expected.length;
}

/**
 * Cheap-gate score: required-substring coverage, forced to 0 when ANY forbidden substring appears
 * (case-insensitive). 1 means every required substring is present and no forbidden one is.
 */
export function groundingScore(output: string, required: string[] = [], forbidden: string[] = []): number {
  const low = output.toLowerCase();
  if (forbidden.some((f) => low.includes(f.toLowerCase()))) return 0;
  return patternMatch(output, required);
}
