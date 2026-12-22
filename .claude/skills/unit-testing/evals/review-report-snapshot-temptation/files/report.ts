import { randomUUID } from 'node:crypto';
import { compareSeverity, riskLevel, riskScore, type Severity } from './severity';

export interface Finding {
  file: string;
  line: number;
  severity: Severity;
  title: string;
  agent: string;
}

export interface ReviewReport {
  id: string;
  pr: number;
  createdAt: string;
  durationMs: number;
  score: number;
  level: 'blocker' | 'needs-work' | 'ok';
  counts: Record<Severity, number>;
  markdown: string;
}

export function buildReviewReport(pr: number, findings: Finding[], startedAt: number): ReviewReport {
  const sorted = [...findings].sort(
    (a, b) => compareSeverity(a.severity, b.severity) || a.file.localeCompare(b.file) || a.line - b.line,
  );
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of sorted) counts[f.severity] += 1;
  const score = riskScore(sorted.map((f) => f.severity));
  const level = riskLevel(score);
  const createdAt = new Date();
  const durationMs = createdAt.getTime() - startedAt;

  const lines = [
    `# Review of PR #${pr}`,
    '',
    `Risk: **${level}** (score ${score}/100) · generated ${createdAt.toISOString()} in ${Math.round(durationMs / 1000)}s`,
    '',
    '| Severity | Count |',
    '|---|---|',
    ...(Object.keys(counts) as Severity[]).filter((s) => counts[s] > 0).map((s) => `| ${s} | ${counts[s]} |`),
    '',
  ];
  if (sorted.length === 0) {
    lines.push('No findings. 🎉');
  } else {
    for (const f of sorted) {
      lines.push(`- **${f.severity.toUpperCase()}** \`${f.file}:${f.line}\` — ${f.title} _(${f.agent})_`);
    }
  }

  return {
    id: randomUUID(),
    pr,
    createdAt: createdAt.toISOString(),
    durationMs,
    score,
    level,
    counts,
    markdown: lines.join('\n'),
  };
}
