import type {
  Skill,
  SkillDetail,
  SkillSource,
  SkillType,
  SkillVersion,
} from '@devdigest/shared';
import { SKILL_LIMITS } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import type { Tx } from '../../db/client.js';
import { ConflictError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { PG_UNIQUE_VIOLATION, restoredNote } from './constants.js';
import { isBodyChange, toSkillDto, toSkillVersionDto } from './helpers.js';
import { SkillsRepository, type EffectiveSkillRow } from './repository.js';

export interface CreateSkillInput {
  name: string;
  description?: string;
  type: SkillType;
  body: string;
  source?: Extract<SkillSource, 'manual' | 'imported_file'>;
}

export interface UpdateSkillInput {
  expected_version?: number;
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  version_note?: string;
  enabled?: boolean;
}

/** postgres-js errors may arrive wrapped (DrizzleQueryError.cause). */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === PG_UNIQUE_VIOLATION || e?.cause?.code === PG_UNIQUE_VIOLATION;
}

const nameTaken = () => new ConflictError('name_taken', 'Skill name already exists');
const versionConflict = (current: number) =>
  new ConflictError('version_conflict', 'This skill was changed elsewhere', {
    current_version: current,
  });

/**
 * Skills service — use cases for the Skills Lab. A skill is configuration TEXT
 * that agents reuse; nothing here interprets or executes a body. Owns tenancy
 * (every call takes workspaceId) and transactions (multi-row writes).
 */
export class SkillsService {
  private repo: SkillsRepository;

  constructor(private container: Container) {
    this.repo = new SkillsRepository(container.db);
  }

  async list(workspaceId: string): Promise<Skill[]> {
    const rows = await this.repo.list(workspaceId);
    return rows.map((r) => toSkillDto(r.row, r.usedBy));
  }

  async get(workspaceId: string, id: string): Promise<SkillDetail> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) throw new NotFoundError('Skill not found');
    const usedBy = await this.repo.usedBy(workspaceId, id);
    return { ...toSkillDto(row, usedBy.length), used_by: usedBy };
  }

  /** Create at v1. Imported skills start DISABLED (they need vetting first). */
  async create(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    const source = input.source ?? 'manual';
    try {
      const row = await this.container.db.transaction((tx) =>
        this.repo.insert(
          {
            workspaceId,
            name: input.name,
            description: input.description ?? '',
            type: input.type,
            source,
            body: input.body,
            enabled: source === 'manual',
          },
          tx,
        ),
      );
      return toSkillDto(row, 0);
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }

  /**
   * Update. A body change bumps the version atomically (guarded by
   * `expected_version`) and writes a version row with the note. An
   * enabled-only patch is exempt from the version check (list toggle).
   */
  async update(workspaceId: string, id: string, patch: UpdateSkillInput): Promise<Skill> {
    const enabledOnly =
      patch.name === undefined &&
      patch.description === undefined &&
      patch.type === undefined &&
      patch.body === undefined;
    try {
      const row = await this.container.db.transaction(async (tx) => {
        const existing = await this.repo.getById(workspaceId, id, tx);
        if (!existing) throw new NotFoundError('Skill not found');
        if (!enabledOnly) {
          if (patch.expected_version === undefined) {
            throw new ValidationError('expected_version is required when editing a skill');
          }
          if (patch.expected_version !== existing.version) throw versionConflict(existing.version);
        }
        let row = await this.repo.updateMeta(
          workspaceId,
          id,
          {
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.description !== undefined ? { description: patch.description } : {}),
            ...(patch.type !== undefined ? { type: patch.type } : {}),
            ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          },
          tx,
        );
        if (isBodyChange(existing.body, patch.body)) {
          row = await this.repo.bumpBody(
            workspaceId,
            id,
            existing.version,
            patch.body!,
            patch.version_note ?? '',
            tx,
          );
          if (!row) throw versionConflict(existing.version + 1);
        }
        return row ?? existing;
      });
      const usedBy = await this.repo.usedBy(workspaceId, id);
      return toSkillDto(row, usedBy.length);
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }

  /**
   * Restore vN as a NEW version (history is never rewritten). No-op when vN's
   * body equals the current body.
   */
  async restore(
    workspaceId: string,
    id: string,
    version: number,
    expectedVersion: number,
  ): Promise<Skill> {
    const row = await this.container.db.transaction(async (tx) => {
      const existing = await this.repo.getById(workspaceId, id, tx);
      if (!existing) throw new NotFoundError('Skill not found');
      if (existing.version !== expectedVersion) throw versionConflict(existing.version);
      const old = await this.repo.getVersion(id, version, tx);
      if (!old) throw new NotFoundError('Skill version not found');
      if (old.body === existing.body) return existing;
      const bumped = await this.repo.bumpBody(
        workspaceId,
        id,
        expectedVersion,
        old.body,
        restoredNote(version),
        tx,
      );
      if (!bumped) throw versionConflict(existing.version + 1);
      return bumped;
    });
    const usedBy = await this.repo.usedBy(workspaceId, id);
    return toSkillDto(row, usedBy.length);
  }

  /**
   * Delete a skill. In ONE transaction: collect the linking agents FIRST (the
   * FK cascade removes the links), delete, then bump + re-snapshot each
   * affected agent — its skill set changed.
   */
  async delete(workspaceId: string, id: string): Promise<{ ok: true; unlinked_agents: number }> {
    const agents = this.container.agentsRepo;
    const unlinked = await this.container.db.transaction(async (tx) => {
      const existing = await this.repo.getById(workspaceId, id, tx);
      if (!existing) throw new NotFoundError('Skill not found');
      const affected = await this.repo.usedBy(workspaceId, id, tx);
      await this.repo.deleteById(workspaceId, id, tx);
      for (const a of affected) await agents.bumpVersionAndSnapshot(tx, workspaceId, a.agent_id);
      return affected.length;
    });
    return { ok: true, unlinked_agents: unlinked };
  }

  async listVersions(workspaceId: string, id: string): Promise<SkillVersion[]> {
    if (!(await this.repo.getById(workspaceId, id))) throw new NotFoundError('Skill not found');
    return (await this.repo.listVersions(id)).map(toSkillVersionDto);
  }

  async getVersion(workspaceId: string, id: string, version: number): Promise<SkillVersion> {
    if (!(await this.repo.getById(workspaceId, id))) throw new NotFoundError('Skill not found');
    const row = await this.repo.getVersion(id, version);
    if (!row) throw new NotFoundError('Skill version not found');
    return toSkillVersionDto(row);
  }

  /**
   * Create or update an EXTRACTED skill (Conventions → "Accept as Skill").
   * Called by other modules through `container.skills`. Body changes bump the
   * version atomically with a note; the evidence file list is replaced. The
   * user accepted it explicitly, so it is enabled and vetted.
   */
  async upsertExtracted(
    workspaceId: string,
    input: { name: string; description: string; body: string; evidenceFiles: string[]; note: string },
    outerTx?: Tx,
  ): Promise<Skill> {
    // Joins the caller's transaction when given (e.g. Conventions accept), so
    // "mark accepted" and "rebuild the skill" commit or roll back together.
    const run = async (tx: Tx) => {
      const existing = await this.repo.getByName(workspaceId, input.name, tx);
      if (!existing) {
        return this.repo.insert(
          {
            workspaceId,
            name: input.name,
            description: input.description,
            type: 'convention',
            source: 'extracted',
            body: input.body,
            enabled: true,
            evidenceFiles: input.evidenceFiles,
          },
          tx,
        );
      }
      await this.repo.setEvidenceFiles(workspaceId, existing.id, input.evidenceFiles, tx);
      if (!isBodyChange(existing.body, input.body)) return existing;
      const bumped = await this.repo.bumpBody(
        workspaceId,
        existing.id,
        existing.version,
        input.body,
        input.note.slice(0, SKILL_LIMITS.VERSION_NOTE_MAX),
        tx,
      );
      if (!bumped) throw versionConflict(existing.version + 1);
      return bumped;
    };
    const row = outerTx ? await run(outerTx) : await this.container.db.transaction(run);
    const usedBy = await this.repo.usedBy(workspaceId, row.id, outerTx);
    return toSkillDto(row, usedBy.length);
  }

  /** Enabled linked skills of an agent, in link order (for the review run). */
  async effectiveForAgent(workspaceId: string, agentId: string): Promise<EffectiveSkillRow[]> {
    return this.repo.effectiveForAgent(workspaceId, agentId);
  }
}
