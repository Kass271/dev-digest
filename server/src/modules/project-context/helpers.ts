import { PROJECT_CONTEXT_LIMITS, type DocumentSourceLabel } from '@devdigest/shared';
import { SOURCE_LABELS } from './constants.js';

/**
 * Pure rules of the project-context module: path syntax, source labels, the
 * effective (agent + skills) document set, its order and its size. No I/O.
 */

/** The one path order of this feature (UTF-16 code units, never locale or SQL). */
export function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isMarkdownPath(path: string): boolean {
  return /\.md$/i.test(path);
}

/** Syntactic check of a caller-supplied path; runs before any file is opened. */
export function pathError(path: string): 'invalid_path' | null {
  const invalid =
    path.startsWith('/') ||
    path.includes('\0') ||
    path.split('/').includes('..') ||
    !isMarkdownPath(path);
  return invalid ? 'invalid_path' : null;
}

/** The deepest directory named specs, docs or insights (any case), else null. */
export function sourceLabel(path: string): DocumentSourceLabel | null {
  const dirs = path.split('/').slice(0, -1);
  for (let i = dirs.length - 1; i >= 0; i--) {
    const dir = dirs[i]!.toLowerCase();
    const label = SOURCE_LABELS.find((l) => l === dir);
    if (label) return label;
  }
  return null;
}

/** Cap an already sorted listing. */
export function limitList(paths: string[]): { paths: string[]; truncated: boolean } {
  const max = PROJECT_CONTEXT_LIMITS.MAX_LISTED_DOCUMENTS;
  return { paths: paths.slice(0, max), truncated: paths.length > max };
}

export interface SkillLink {
  agentId: string;
  skillId: string;
  skillName: string;
}

export interface DocOrigin {
  viaAgent: boolean;
  viaSkills: string[];
}

/**
 * Effective documents per agent: its own attachments plus those of its skills,
 * each path once. `links` must hold only enabled skills of workspace agents.
 */
export function effectiveContexts(input: {
  agentOwn: ReadonlyMap<string, readonly string[]>;
  skillOwn: ReadonlyMap<string, readonly string[]>;
  links: readonly SkillLink[];
}): Map<string, Map<string, DocOrigin>> {
  const result = new Map<string, Map<string, DocOrigin>>();
  const originOf = (agentId: string, path: string): DocOrigin => {
    let docs = result.get(agentId);
    if (!docs) result.set(agentId, (docs = new Map()));
    let origin = docs.get(path);
    if (!origin) docs.set(path, (origin = { viaAgent: false, viaSkills: [] }));
    return origin;
  };

  for (const [agentId, paths] of input.agentOwn) {
    for (const path of paths) originOf(agentId, path).viaAgent = true;
  }
  for (const link of input.links) {
    for (const path of input.skillOwn.get(link.skillId) ?? []) {
      const origin = originOf(link.agentId, path);
      if (!origin.viaSkills.includes(link.skillName)) origin.viaSkills.push(link.skillName);
    }
  }
  return result;
}

/** How many agents have each path in their effective set. */
export function usedByCounts(
  effective: ReadonlyMap<string, ReadonlyMap<string, unknown>>,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const docs of effective.values()) {
    for (const path of docs.keys()) counts.set(path, (counts.get(path) ?? 0) + 1);
  }
  return counts;
}

/** Code-unit order of names, then ids. */
function byNameThenId(a: { id: string; name: string }, b: { id: string; name: string }): number {
  return comparePaths(a.name, b.name) || comparePaths(a.id, b.id);
}

/**
 * The order of attached documents for a brief: each workspace agent's effective
 * documents (agents by name, then id), then those of the skills no agent reached
 * (by name, then id). A path keeps its first position; the order within one
 * agent or skill is the user's and is never re-sorted.
 */
export function briefDocumentOrder(
  agents: readonly { id: string; name: string }[],
  effective: ReadonlyMap<string, ReadonlyMap<string, unknown>>,
  skillOwn: readonly { id: string; name: string; paths: readonly string[] }[],
  reachedSkillIds: ReadonlySet<string>,
): string[] {
  const order = new Set<string>();
  for (const agent of [...agents].sort(byNameThenId)) {
    for (const path of effective.get(agent.id)?.keys() ?? []) order.add(path);
  }
  for (const skill of [...skillOwn].sort(byNameThenId)) {
    if (reachedSkillIds.has(skill.id)) continue;
    for (const path of skill.paths) order.add(path);
  }
  return [...order];
}

/** Size over the current readable documents only (missing and unreadable ones add nothing). */
export function sizeOf(
  paths: Iterable<string>,
  charsByPath: ReadonlyMap<string, number | null>,
): { chars: number; count: number } {
  let chars = 0;
  let count = 0;
  for (const path of paths) {
    const size = charsByPath.get(path);
    if (size === null || size === undefined) continue;
    chars += size;
    count += 1;
  }
  return { chars, count };
}
