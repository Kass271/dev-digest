/* Pure helpers for CreateSkillDrawer (file import + validation). */
import { SKILL_LIMITS } from "../../../../lib/skills";
import { isValidSkillName, slugifySkillName } from "../../../../lib/skills";
import { IMPORT_EXTENSIONS, MAX_IMPORT_BYTES } from "../../constants";

/** Error keys (under `skills.create`) a file import can fail with. */
export type FileError =
  | { key: "fileWrongType" }
  | { key: "fileTooLarge" }
  | { key: "fileTooLong"; count: number }
  | { key: "fileReadFailed" };

export function hasAllowedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return IMPORT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Pre-read checks: extension + the 1 MB browser guard. */
export function checkFile(file: { name: string; size: number }): FileError | null {
  if (!hasAllowedExtension(file.name)) return { key: "fileWrongType" };
  if (file.size > MAX_IMPORT_BYTES) return { key: "fileTooLarge" };
  return null;
}

/** Post-read check: the SAME body limit the server enforces. */
export function checkText(text: string): FileError | null {
  if (text.length > SKILL_LIMITS.BODY_MAX_CHARS) return { key: "fileTooLong", count: text.length };
  return null;
}

/** Slug of the first Markdown `#` heading (any level), or "" if there is none. */
export function nameFromHeading(text: string): string {
  const m = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/m.exec(text);
  return m?.[1] ? slugifySkillName(m[1]) : "";
}

/** Read a File as UTF-8 text via FileReader. */
export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsText(file);
  });
}

export interface CreateForm {
  name: string;
  description: string;
  body: string;
}

/** Field errors as i18n keys under `skills.config` (shared with the editor). */
export function validateSkillForm(f: CreateForm): { name?: string; description?: string; body?: string } {
  const errors: { name?: string; description?: string; body?: string } = {};
  if (!isValidSkillName(f.name)) errors.name = "nameInvalid";
  if (f.description.length > SKILL_LIMITS.DESCRIPTION_MAX) errors.description = "descriptionTooLong";
  if (!f.body.trim()) errors.body = "bodyEmpty";
  else if (f.body.length > SKILL_LIMITS.BODY_MAX_CHARS) errors.body = "bodyTooLong";
  return errors;
}
