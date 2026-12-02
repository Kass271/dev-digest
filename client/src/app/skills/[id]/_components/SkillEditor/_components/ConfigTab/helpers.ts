import { SKILL_LIMITS } from "../../../../../../../lib/skills";
import { ApiError } from "../../../../../../../lib/api";
import { isValidSkillName } from "../../../../../../../lib/skills";
import type { SkillDraftFields } from "../../useSkillDraft";

/** Field error keys (under `skills.config`) for the editor draft. */
export function validateDraft(f: SkillDraftFields, versionNote: string) {
  const errors: Partial<Record<"name" | "description" | "body" | "versionNote", string>> = {};
  if (!isValidSkillName(f.name)) errors.name = "nameInvalid";
  if (f.description.length > SKILL_LIMITS.DESCRIPTION_MAX) errors.description = "descriptionTooLong";
  if (!f.body.trim()) errors.body = "bodyEmpty";
  else if (f.body.length > SKILL_LIMITS.BODY_MAX_CHARS) errors.body = "bodyTooLong";
  if (versionNote.length > SKILL_LIMITS.VERSION_NOTE_MAX) errors.versionNote = "versionNoteTooLong";
  return errors;
}

/** The server's current version from a 409 version_conflict, else null. */
export function conflictVersion(err: unknown): number | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "version_conflict") return null;
  const v = (err.details as { current_version?: unknown } | undefined)?.current_version;
  return typeof v === "number" ? v : null;
}
