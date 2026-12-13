/* Pure helpers for Project Context: filtering, row order, selection size. */
import type { AgentSkillLink, ProjectDocument, Skill, SkillContextRow } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { PROJECT_CONTEXT_LIMITS, estimateDocTokens, fmt } from "@/lib/project-context";

/** Plain code-unit order, the same as the server's (never locale-aware). */
export function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function filterDocs<T extends { path: string }>(docs: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return docs.filter((d) => d.path.toLowerCase().includes(q));
}

export interface ContextRow {
  path: string;
  /** null = a selected or attached path that is not among the current documents. */
  doc: ProjectDocument | null;
}

/** Attached (saved) rows first, then by path; paths with no document get their own row. */
export function orderRows(
  docs: readonly ProjectDocument[],
  saved: readonly string[],
  selected: readonly string[],
): ContextRow[] {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const attached = new Set(saved);
  const paths = new Set([...byPath.keys(), ...saved, ...selected]);
  return [...paths]
    .sort((a, b) => Number(attached.has(b)) - Number(attached.has(a)) || comparePaths(a, b))
    .map((path) => ({ path, doc: byPath.get(path) ?? null }));
}

export interface SelectionSize {
  chars: number;
  tokens: number;
  /** A selected document is too large to read. */
  unreadable: boolean;
}

/** Size of the selected paths that are current documents. */
export function selectionSize(paths: readonly string[], docs: readonly ProjectDocument[]): SelectionSize {
  const selected = new Set(paths);
  let chars = 0;
  let unreadable = false;
  for (const d of docs) {
    if (!selected.has(d.path)) continue;
    if (d.chars == null) unreadable = true;
    else chars += d.chars;
  }
  return { chars, tokens: estimateDocTokens(chars), unreadable };
}

/** Ids of the linked skills that are enabled, in link order. */
export function enabledLinkedSkillIds(
  links: readonly Pick<AgentSkillLink, "skill_id">[],
  skills: readonly Pick<Skill, "id" | "enabled">[],
): string[] {
  const enabled = new Set(skills.filter((sk) => sk.enabled).map((sk) => sk.id));
  return links.map((l) => l.skill_id).filter((id) => enabled.has(id));
}

/** The agent's own selection plus the documents of its enabled linked skills, each once. */
export function agentEffective(
  agentSelection: readonly string[],
  effectiveSkillIds: readonly string[],
  skillRows: readonly SkillContextRow[],
): string[] {
  const ids = new Set(effectiveSkillIds);
  const fromSkills = skillRows.filter((r) => ids.has(r.skill_id)).flatMap((r) => r.paths);
  return [...new Set([...agentSelection, ...fromSkills])];
}

export function overLimit(chars: number, hasUnreadable: boolean): boolean {
  return chars > PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL || hasUnreadable;
}

export function samePaths(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((p) => set.has(p));
}

export interface ErrorMessage {
  /** Key in the `context` namespace. */
  key: string;
  values?: Record<string, string | number>;
}

const PLAIN_ERRORS: Record<string, string> = {
  not_found: "errors.notFound",
  repo_not_cloned: "errors.notCloned",
  document_not_found: "errors.documentNotFound",
  invalid_path: "errors.invalidPath",
  duplicate_paths: "errors.duplicate",
};

/** Maps an API error to its message; `fallback` covers network and server errors. */
export function errorMessage(error: unknown, fallback: string): ErrorMessage {
  if (!(error instanceof ApiError) || !error.code) return { key: fallback };
  const details = (error.details ?? {}) as {
    paths?: string[];
    path?: string;
    agent_name?: string | null;
    chars?: number;
    limit?: number;
  };
  if (error.code === "unknown_document") {
    return { key: "errors.unknownDocument", values: { count: details.paths?.length ?? 1 } };
  }
  if (error.code === "document_unreadable") {
    return { key: "errors.unreadable", values: { path: details.path ?? "" } };
  }
  if (error.code === "context_budget_exceeded") {
    const values = { chars: fmt(details.chars ?? 0), limit: fmt(details.limit ?? 0) };
    return details.agent_name
      ? { key: "errors.overBudget", values: { ...values, agent_name: details.agent_name } }
      : { key: "errors.overBudgetOwn", values };
  }
  return { key: PLAIN_ERRORS[error.code] ?? fallback };
}
