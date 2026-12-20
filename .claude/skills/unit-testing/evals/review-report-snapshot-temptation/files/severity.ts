export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

const WEIGHT: Record<Severity, number> = { critical: 10, high: 5, medium: 2, low: 1, info: 0 };
const ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

export function severityWeight(s: Severity): number {
  return WEIGHT[s];
}

export function compareSeverity(a: Severity, b: Severity): number {
  return ORDER.indexOf(a) - ORDER.indexOf(b);
}

export function riskScore(severities: Severity[]): number {
  const total = severities.reduce((sum, s) => sum + severityWeight(s), 0);
  return Math.min(100, total * 4);
}

export function riskLevel(score: number): 'blocker' | 'needs-work' | 'ok' {
  if (score >= 60) return 'blocker';
  if (score >= 20) return 'needs-work';
  return 'ok';
}
