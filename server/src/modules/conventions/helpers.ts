import type { ConventionCandidate } from '@devdigest/shared';
import type { ConventionRow } from './repository.js';

/** Collapse whitespace so a snippet matches regardless of indentation/newlines. */
export function normalizeWs(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Grounding: a candidate survives only if its evidence file is one of the files
 * actually read AND its snippet really occurs in that file.
 */
export function isGrounded(
  candidate: { evidence_path: string; evidence_snippet: string },
  filesRead: Map<string, string>,
): boolean {
  const content = filesRead.get(candidate.evidence_path);
  if (content === undefined) return false;
  const snippet = normalizeWs(candidate.evidence_snippet);
  return snippet.length > 0 && normalizeWs(content).includes(snippet);
}

export function clampConfidence(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

export function toConventionDto(row: ConventionRow): ConventionCandidate {
  return {
    id: row.id,
    rule: row.rule,
    evidence_path: row.evidencePath ?? '',
    evidence_snippet: row.evidenceSnippet ?? '',
    confidence: clampConfidence(row.confidence ?? 0),
    accepted: row.accepted,
  };
}

/**
 * Body of the `repo-conventions` skill: every accepted convention, grouped by
 * repo, each with its evidence path. Plain Markdown — configuration text only.
 */
export function buildConventionsSkillBody(
  groups: { repo: string; rules: { rule: string; evidencePath: string | null }[] }[],
): string {
  const lines = [
    '# Repo conventions',
    '',
    'House conventions extracted from the repository and accepted by a reviewer.',
    'Report a WARNING when new code in the diff breaks one of them, and cite the convention.',
  ];
  for (const g of groups) {
    lines.push('', `## ${g.repo}`);
    for (const r of g.rules) {
      lines.push(`- ${r.rule}${r.evidencePath ? ` (evidence: \`${r.evidencePath}\`)` : ''}`);
    }
  }
  return lines.join('\n');
}
