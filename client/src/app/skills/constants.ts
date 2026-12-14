/* Route-level constants for /skills, shared by its _components. */

/** How a new skill is created from the Add Skill menu / drawer. */
export type CreateMode = "scratch" | "file";

/** File extensions accepted by "Import from file". */
export const IMPORT_EXTENSIONS = [".md", ".txt"] as const;

/** Browser-protection guard only: refuse to read files above 1 MB into memory.
 *  The real limit is SKILL_LIMITS.BODY_MAX_CHARS on the decoded text. */
export const MAX_IMPORT_BYTES = 1_000_000;

/** Skill editor tabs, in display order (`?tab=`). */
export const SKILL_TABS = ["config", "context", "preview", "stats", "versions"] as const;
export type SkillTab = (typeof SKILL_TABS)[number];
export const DEFAULT_SKILL_TAB: SkillTab = "config";
