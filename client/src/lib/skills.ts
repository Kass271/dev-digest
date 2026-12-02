/* skills.ts — skill domain constants + pure helpers shared by the Skills Lab
   (/skills) and the Agent Editor Skills tab. Labels are i18n KEYS under the
   `skills` namespace; colours/icons come from the design (screen_skills.jsx). */
import type { IconName } from "@devdigest/ui";
import type { SkillSource, SkillType } from "@devdigest/shared";

/**
 * Client-local mirror of `SKILL_LIMITS` from `@devdigest/shared`. The client
 * may import only TYPES from the vendored shared package (a runtime value pulls
 * `vendor/shared/index.ts` into the webpack bundle, whose `./contracts/*.js`
 * re-exports Next can't resolve — see `lib/feature-models.ts`). Keep in sync;
 * `skills.test.ts` asserts it equals the shared value.
 */
export const SKILL_LIMITS = {
  NAME_PATTERN: /^[a-z0-9][a-z0-9-]{0,63}$/,
  NAME_MAX: 64,
  DESCRIPTION_MAX: 500,
  BODY_MAX_CHARS: 20_000,
  VERSION_NOTE_MAX: 200,
  MAX_SKILLS_PER_AGENT: 12,
  MAX_SKILLS_PROMPT_CHARS: 40_000,
} as const;

/** Skill type → tint colour + i18n label key. */
export const SKILL_TYPE: Record<SkillType, { color: string; labelKey: string }> = {
  rubric: { color: "#3b82f6", labelKey: "listItem.type.rubric" },
  convention: { color: "#10b981", labelKey: "listItem.type.convention" },
  security: { color: "#ef4444", labelKey: "listItem.type.security" },
  custom: { color: "#999999", labelKey: "listItem.type.custom" },
};

/** Skill types in display order (Type select). */
export const SKILL_TYPES: readonly SkillType[] = ["rubric", "convention", "security", "custom"];

/** Skill source → icon + i18n label key. */
export const SKILL_SOURCE: Record<SkillSource, { icon: IconName; labelKey: string }> = {
  manual: { icon: "Edit", labelKey: "listItem.source.manual" },
  extracted: { icon: "Wrench", labelKey: "listItem.source.extracted" },
  community: { icon: "Globe", labelKey: "listItem.source.community" },
  imported_url: { icon: "Link", labelKey: "listItem.source.imported_url" },
  imported_file: { icon: "Upload", labelKey: "listItem.source.imported_file" },
};

/** Rough token estimate used everywhere in the UI (chars / 4, like reviewer-core logs). */
export const CHARS_PER_TOKEN = 4;
export function estimateTokens(text: string | number): number {
  const chars = typeof text === "number" ? text : text.length;
  return Math.round(chars / CHARS_PER_TOKEN);
}

/** True when `name` is a valid skill slug (same rule as the server). */
export function isValidSkillName(name: string): boolean {
  return SKILL_LIMITS.NAME_PATTERN.test(name);
}

/** Lower-case slug suitable as a skill name ("PR Quality Rubric!" → "pr-quality-rubric"). */
export function slugifySkillName(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SKILL_LIMITS.NAME_MAX)
    .replace(/-+$/g, "");
}

/** Field error keys (under `skills.config`) for a skill's name/description/body. */
export type SkillFieldErrors = Partial<Record<"name" | "description" | "body", string>>;

/** Name/description/body rules shared by the create drawer and the editor (same limits as the server). */
export function validateSkillFields(f: { name: string; description: string; body: string }): SkillFieldErrors {
  const errors: SkillFieldErrors = {};
  if (!isValidSkillName(f.name)) errors.name = "nameInvalid";
  if (f.description.length > SKILL_LIMITS.DESCRIPTION_MAX) errors.description = "descriptionTooLong";
  if (!f.body.trim()) errors.body = "bodyEmpty";
  else if (f.body.length > SKILL_LIMITS.BODY_MAX_CHARS) errors.body = "bodyTooLong";
  return errors;
}
