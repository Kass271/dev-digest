import type {
  EvalCase,
  EvalCaseDraft,
  EvalCaseInput,
  EvalCaseListItem,
  EvalExpectation,
  FindingCategory,
  Severity,
} from '@devdigest/shared';
import {
  AppError,
  ConflictError,
  NotFoundError,
} from '../../platform/errors.js';
import { EVAL_ERROR, PG_UNIQUE_VIOLATION } from './constants.js';
import { nextFreeName, slugify, validateCaseInput } from './helpers.js';
import type { CaseValues, EvalCaseRow, EvalsRepository } from './repository.js';

/** Narrow ports of the cases service; the container wires them (onion: no module internals). */
export interface EvalCasesPorts {
  store: Pick<
    EvalsRepository,
    | 'findAgent'
    | 'listCases'
    | 'getCase'
    | 'latestResults'
    | 'caseNames'
    | 'insertCase'
    | 'updateCase'
    | 'deleteCase'
    | 'findingForDraft'
  >;
  /** Unified diff text of one file of a PR ('' when it cannot be loaded). */
  fileDiff(workspaceId: string, prId: string, path: string): Promise<string>;
}

/** postgres-js errors may arrive wrapped (DrizzleQueryError.cause). */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === PG_UNIQUE_VIOLATION || e?.cause?.code === PG_UNIQUE_VIOLATION;
}

const duplicateName = () =>
  new ConflictError(EVAL_ERROR.duplicateCaseName, 'A case with this name already exists for this agent');

export function toEvalCase(row: EvalCaseRow): EvalCase {
  return {
    id: row.id,
    owner_kind: row.ownerKind,
    owner_id: row.ownerId,
    name: row.name,
    input_diff: row.inputDiff ?? '',
    input_meta: (row.inputMeta as EvalCase['input_meta']) ?? null,
    expected_output: (row.expectedOutput as EvalExpectation[] | null) ?? [],
    notes: row.notes,
    source_finding_id: row.sourceFindingId,
  };
}

const toValues = (input: EvalCaseInput): CaseValues => ({
  name: input.name.trim(),
  inputDiff: input.input_diff,
  inputMeta: input.input_meta ?? null,
  expectedOutput: input.expected_output.map((e) => ({ ...e, end_line: e.end_line ?? e.start_line })),
  notes: input.notes ?? null,
  sourceFindingId: input.source_finding_id ?? null,
});

export class EvalCasesService {
  constructor(private p: EvalCasesPorts) {}

  private async requireAgent(workspaceId: string, agentId: string): Promise<void> {
    if (!(await this.p.store.findAgent(workspaceId, agentId))) throw new NotFoundError();
  }

  /** IF-1: the agent's cases by name, each with the status of its latest result. */
  async list(workspaceId: string, agentId: string): Promise<EvalCaseListItem[]> {
    await this.requireAgent(workspaceId, agentId);
    const rows = await this.p.store.listCases(workspaceId, agentId);
    const latest = await this.p.store.latestResults(workspaceId, rows.map((r) => r.id));
    return rows.map((row) => {
      const r = latest.get(row.id);
      return {
        ...toEvalCase(row),
        status: r?.status ?? 'never_run',
        got: r ? r.got : null,
        last_ran_at: r ? r.finishedAt.toISOString() : null,
        last_duration_ms: r?.durationMs ?? null,
        last_cost_usd: r?.costUsd ?? null,
      };
    });
  }

  /** IF-2 */
  async create(workspaceId: string, agentId: string, input: EvalCaseInput): Promise<EvalCase> {
    await this.requireAgent(workspaceId, agentId);
    const names = await this.p.store.caseNames(workspaceId, agentId);
    this.check(input, names, names.length);
    try {
      return toEvalCase(await this.p.store.insertCase(workspaceId, agentId, toValues(input)));
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicateName();
      throw err;
    }
  }

  /** IF-3 */
  async update(workspaceId: string, id: string, input: EvalCaseInput): Promise<EvalCase> {
    const existing = await this.p.store.getCase(workspaceId, id);
    if (!existing?.agentId) throw new NotFoundError();
    const names = await this.p.store.caseNames(workspaceId, existing.agentId, id);
    this.check(input, names, 0);
    try {
      const row = await this.p.store.updateCase(workspaceId, id, toValues(input));
      if (!row) throw new NotFoundError();
      return toEvalCase(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicateName();
      throw err;
    }
  }

  /** IF-4 */
  async remove(workspaceId: string, id: string): Promise<{ ok: true }> {
    if (!(await this.p.store.deleteCase(workspaceId, id))) throw new NotFoundError();
    return { ok: true };
  }

  /** IF-5: an unsaved draft; nothing is persisted. */
  async draftFromFinding(workspaceId: string, findingId: string): Promise<EvalCaseDraft> {
    const f = await this.p.store.findingForDraft(workspaceId, findingId);
    if (!f) throw new NotFoundError();
    if (!f.acceptedAt && !f.dismissedAt) {
      throw new ConflictError(EVAL_ERROR.findingNotTriaged, 'Accept or dismiss the finding first');
    }
    if (!f.agentId || !(await this.p.store.findAgent(workspaceId, f.agentId))) {
      throw new ConflictError(
        EVAL_ERROR.agentMissing,
        'The agent that produced this finding no longer exists',
      );
    }
    const names = await this.p.store.caseNames(workspaceId, f.agentId);
    const diff = await this.p.fileDiff(workspaceId, f.prId, f.file);
    return {
      owner_id: f.agentId,
      name: nextFreeName(slugify(f.title), names),
      input_diff: diff,
      input_meta: { title: f.prTitle, description: f.prBody ?? '' },
      expected_output: [
        {
          kind: f.acceptedAt ? 'must_find' : 'must_not_flag',
          file: f.file,
          start_line: f.startLine,
          end_line: f.endLine,
          severity: f.severity as Severity,
          category: f.category as FindingCategory,
          title: f.title,
        },
      ],
      source_finding_id: findingId,
      warnings: diff ? [] : ['diff_unavailable'],
    };
  }

  private check(input: EvalCaseInput, names: string[], count: number): void {
    const v = validateCaseInput(input, names, count);
    if (v) throw new AppError(v.code, v.message, v.status, v.details);
  }
}
