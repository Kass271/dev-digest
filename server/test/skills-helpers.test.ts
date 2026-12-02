import { describe, it, expect } from 'vitest';
import { isBodyChange, needsVetting, toSkillDto } from '../src/modules/skills/helpers.js';
import type { SkillRow } from '../src/db/rows.js';

const row = (over: Partial<SkillRow> = {}): SkillRow => ({
  id: 's1',
  workspaceId: 'w',
  name: 'rubric',
  description: '',
  type: 'rubric',
  source: 'manual',
  body: 'b',
  enabled: true,
  version: 1,
  evidenceFiles: null,
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  vettedAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  ...over,
});

describe('skills helpers', () => {
  it('needsVetting: only imported skills that were never enabled', () => {
    expect(needsVetting(row({ source: 'manual' }))).toBe(false);
    expect(needsVetting(row({ source: 'imported_file' }))).toBe(true);
    expect(needsVetting(row({ source: 'imported_url' }))).toBe(true);
    expect(needsVetting(row({ source: 'imported_file', vettedAt: new Date() }))).toBe(false);
  });

  it('isBodyChange: undefined or identical body is not a change', () => {
    expect(isBodyChange('a', undefined)).toBe(false);
    expect(isBodyChange('a', 'a')).toBe(false);
    expect(isBodyChange('a', 'b')).toBe(true);
  });

  it('toSkillDto maps the row and includes used_by_count only when given', () => {
    const dto = toSkillDto(row({ source: 'imported_file' }), 2);
    expect(dto).toMatchObject({ id: 's1', needs_vetting: true, used_by_count: 2, updated_at: '2026-12-01T00:00:00.000Z' });
    expect('used_by_count' in toSkillDto(row())).toBe(false);
  });
});
