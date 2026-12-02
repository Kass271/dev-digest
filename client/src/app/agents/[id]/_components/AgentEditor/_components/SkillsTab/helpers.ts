/* Pure helpers for the agent SkillsTab: ordering, filtering and the prompt budget. */
import type { Skill } from "@devdigest/shared";
import { SKILL_LIMITS } from "../../../../../../../lib/skills";
import { estimateTokens } from "../../../../../../../lib/skills";

/** Dedupe while keeping first occurrence order (the payload is built from a Set). */
export function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

/** Attach (append at the end) or detach a skill. */
export function toggleId(order: readonly string[], id: string): string[] {
  return order.includes(id) ? order.filter((x) => x !== id) : uniqueIds([...order, id]);
}

/** Move `id` one step up (-1) or down (+1); no-op at the ends. */
export function moveId(order: readonly string[], id: string, delta: -1 | 1): string[] {
  const i = order.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const next = [...order];
  next[i] = order[j]!;
  next[j] = order[i]!;
  return next;
}

/** Move `id` to the position currently held by `targetId` (drag & drop). */
export function moveBefore(order: readonly string[], id: string, targetId: string): string[] {
  if (id === targetId) return [...order];
  const from = order.indexOf(id);
  const to = order.indexOf(targetId);
  if (from < 0 || to < 0) return [...order];
  const next = order.filter((x) => x !== id);
  next.splice(to, 0, id);
  return next;
}

/** Checked skills (in link order) followed by unchecked ones (server name order). */
export function displayRows(skills: readonly Skill[], order: readonly string[]): Skill[] {
  const byId = new Map(skills.map((sk) => [sk.id, sk]));
  const checked = order.map((id) => byId.get(id)).filter((x): x is Skill => !!x);
  const rest = skills.filter((sk) => !order.includes(sk.id));
  return [...checked, ...rest];
}

export function matchesFilter(sk: Skill, q: string): boolean {
  const needle = q.trim().toLowerCase();
  return !needle || sk.name.toLowerCase().includes(needle) || sk.description.toLowerCase().includes(needle);
}

/** Prompt budget of the ENABLED, checked skills (disabled ones are skipped at run time). */
export function skillBudget(skills: readonly Skill[], order: readonly string[]) {
  const byId = new Map(skills.map((sk) => [sk.id, sk]));
  const active = order.map((id) => byId.get(id)).filter((sk): sk is Skill => !!sk && sk.enabled);
  const chars = active.reduce((n, sk) => n + sk.body.length, 0);
  return {
    count: active.length,
    chars,
    tokens: estimateTokens(chars),
    overChars: chars > SKILL_LIMITS.MAX_SKILLS_PROMPT_CHARS,
  };
}
