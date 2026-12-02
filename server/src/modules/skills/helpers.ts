import type { Skill, SkillSource, SkillType, SkillVersion } from '@devdigest/shared';
import type { SkillRow, SkillVersionRow } from '../../db/rows.js';

/**
 * Pure helpers for the skills module. A skill is configuration TEXT only —
 * nothing here (or anywhere) interprets or executes a body.
 */

/** Imported (from a file or URL) and never enabled → the user must vet it. */
export function needsVetting(row: Pick<SkillRow, 'source' | 'vettedAt'>): boolean {
  return (row.source === 'imported_file' || row.source === 'imported_url') && row.vettedAt == null;
}

/** True when a patch actually changes the body (only that creates a version). */
export function isBodyChange(existingBody: string, nextBody: string | undefined): boolean {
  return nextBody !== undefined && nextBody !== existingBody;
}

export function toSkillDto(row: SkillRow, usedByCount?: number): Skill {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type as SkillType,
    source: row.source as SkillSource,
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    evidence_files: row.evidenceFiles ?? null,
    updated_at: row.updatedAt.toISOString(),
    needs_vetting: needsVetting(row),
    ...(usedByCount !== undefined ? { used_by_count: usedByCount } : {}),
  };
}

export function toSkillVersionDto(row: SkillVersionRow): SkillVersion {
  return {
    skill_id: row.skillId,
    version: row.version,
    body: row.body,
    note: row.note,
    created_at: row.createdAt.toISOString(),
  };
}
