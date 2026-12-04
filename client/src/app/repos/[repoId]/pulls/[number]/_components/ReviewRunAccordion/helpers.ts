import type { FindingRecord, Severity } from "@devdigest/shared";

export type SeverityCounts = Record<Severity, number>;

/** Non-dismissed findings of a run, counted per severity (drives the counters). */
export function countBySeverity(findings: FindingRecord[]): SeverityCounts {
  const counts: SeverityCounts = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  for (const f of findings) if (!f.dismissed_at) counts[f.severity] += 1;
  return counts;
}

/**
 * Findings to list for the active severity filter. No filter ⇒ everything
 * (dismissed ones included, muted by FindingCard). With a filter ⇒ only the
 * non-dismissed findings of that severity, so the list matches the counter.
 */
export function filterBySeverity(findings: FindingRecord[], severity: Severity | null): FindingRecord[] {
  if (!severity) return findings;
  return findings.filter((f) => f.severity === severity && !f.dismissed_at);
}
