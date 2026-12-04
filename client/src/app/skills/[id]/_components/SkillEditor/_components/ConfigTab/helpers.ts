import { SKILL_LIMITS, validateSkillFields, type SkillFieldErrors } from "@/lib/skills";
import { ApiError } from "@/lib/api";
import type { SkillDraftFields } from "../../useSkillDraft";

/** Field error keys (under `skills.config`) for the editor draft. The version
    note is validated only when the body changed (the note field shows only then). */
export function validateDraft(f: SkillDraftFields, versionNote: string, bodyDirty: boolean) {
  const errors: SkillFieldErrors & { versionNote?: string } = validateSkillFields(f);
  if (bodyDirty && versionNote.length > SKILL_LIMITS.VERSION_NOTE_MAX) errors.versionNote = "versionNoteTooLong";
  return errors;
}

/** The server's current version from a 409 version_conflict, else null. */
export function conflictVersion(err: unknown): number | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "version_conflict") return null;
  const v = (err.details as { current_version?: unknown } | undefined)?.current_version;
  return typeof v === "number" ? v : null;
}
