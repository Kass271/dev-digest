import { z } from 'zod';
import type { ConventionAcceptResult, ConventionCandidate } from '@devdigest/shared';
import { sizeSection, wrapUntrusted, type PromptSectionInfo } from '@devdigest/reviewer-core';
import type { Container } from '../../platform/container.js';
import { ConflictError, NotFoundError, ValidationError } from '../../platform/errors.js';
import type { Tx } from '../../db/client.js';
import { readContainedFile } from '../../platform/contained-read.js';
import { correlationIdOf, logPrompt, type PromptLogSink } from '../../platform/prompt-log.js';
import { RepoService } from '../repos/service.js';
import { defaultFeatureModel, getFeatureModelOverride } from '../settings/feature-models.js';
import {
  CONVENTIONS_SKILL_NAME,
  MAX_CANDIDATES,
  MAX_FILE_CHARS,
  MAX_SELECTED_FILES,
  SAMPLE_FILES,
} from './constants.js';
import {
  buildConventionsSkillBody,
  clampConfidence,
  isGrounded,
  toConventionDto,
} from './helpers.js';
import { ConventionsRepository } from './repository.js';

/** Step 1: the model picks which sampled files best show the house style. */
export const ConventionFileSelection = z.object({
  paths: z.array(z.string()).max(MAX_SELECTED_FILES),
});

/** Step 2: candidate conventions, each with verbatim evidence from a read file. */
export const ConventionExtraction = z.object({
  conventions: z
    .array(
      z.object({
        rule: z.string().min(1).max(300),
        evidence_path: z.string(),
        evidence_snippet: z.string().max(1_500),
        confidence: z.number(),
      }),
    )
    .max(MAX_CANDIDATES * 2),
});

const SYSTEM =
  'You are a senior engineer documenting the HOUSE CONVENTIONS of a code base: ' +
  'naming, error handling, structure, async style, validation, testing patterns. ' +
  'Only report a convention that the given code clearly and repeatedly follows. ' +
  'Never invent files or code. Each rule is one imperative sentence.';

const notIndexed = () =>
  new ConflictError(
    'repo_not_indexed',
    'This repository is not cloned and indexed yet — import it and wait for indexing.',
  );

/**
 * Conventions use cases: repo → sampled files → LLM (2 steps) → grounded
 * candidates → accept/edit/reject → the `repo-conventions` skill. Tenancy is
 * checked on every call; the skill is written through the skills service.
 */
export class ConventionsService {
  private repo: ConventionsRepository;
  private repos: RepoService;

  constructor(private container: Container) {
    this.repo = new ConventionsRepository(container.db);
    this.repos = new RepoService(container);
  }

  private async requireRepo(workspaceId: string, repoId: string) {
    const repo = await this.repos.get(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionCandidate[]> {
    await this.requireRepo(workspaceId, repoId);
    return (await this.repo.listForRepo(workspaceId, repoId)).map(toConventionDto);
  }

  async extract(
    workspaceId: string,
    repoId: string,
    log?: PromptLogSink,
  ): Promise<ConventionCandidate[]> {
    const repo = await this.requireRepo(workspaceId, repoId);
    if (!repo.clone_path) throw notIndexed();
    const samples = await this.container.repoIntel.getConventionSamples(repoId, SAMPLE_FILES);
    if (samples.length === 0) throw notIndexed();

    // Settings → Models → Conventions (falls back to the registry default).
    const choice =
      (await getFeatureModelOverride(this.container, workspaceId, 'conventions')) ??
      defaultFeatureModel('conventions');
    const llm = await this.container.llm(choice.provider);
    const sessionId = `${repo.full_name}:conventions`;

    // Content-free prompt log (sizes only) — one record per LLM call.
    const count = (t: string) => this.container.tokenizer.count(t);
    const size = (name: string, source: PromptSectionInfo['source'], text: string, wrapped: boolean) =>
      sizeSection(name, source, text, wrapped, count);
    const logCall = (sections: PromptSectionInfo[]) =>
      logPrompt(log, {
        feature: 'conventions',
        provider: choice.provider,
        model: choice.model,
        correlationId: correlationIdOf(log),
        sessionId,
        sections: [size('system', 'builtin', SYSTEM, false), ...sections],
      });

    // Step 1 — choose files (paths not in the sample are ignored).
    logCall([size('file_list', 'repo_file', samples.join('\n'), true)]);
    const pick = await llm.completeStructured({
      model: choice.model,
      schema: ConventionFileSelection,
      schemaName: 'ConventionFileSelection',
      sessionId,
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content:
            `Pick up to ${MAX_SELECTED_FILES} files that best show the house conventions of ` +
            `${repo.full_name}. Answer with paths from this list only.\n\n` +
            wrapUntrusted('file-list', samples.join('\n')),
        },
      ],
    });
    const allowed = new Set(samples);
    const chosen = [...new Set(pick.data.paths)].filter((p) => allowed.has(p)).slice(0, MAX_SELECTED_FILES);
    const paths = chosen.length > 0 ? chosen : samples.slice(0, MAX_SELECTED_FILES);

    // Read the files safely from the clone (no symlink escapes, size-capped).
    const filesRead = new Map<string, string>();
    for (const p of paths) {
      const content = await readContainedFile(repo.clone_path, p);
      if (content) filesRead.set(p, content.slice(0, MAX_FILE_CHARS));
    }
    if (filesRead.size === 0) throw notIndexed();

    // Step 2 — extract conventions with verbatim evidence.
    const files = [...filesRead.entries()]
      .map(([p, c]) => wrapUntrusted(`file:${p}`, c))
      .join('\n\n');
    logCall(
      [...filesRead.entries()].map(([p, c]) => size(`file:${p}`, 'repo_file', c, true)),
    );
    const out = await llm.completeStructured({
      model: choice.model,
      schema: ConventionExtraction,
      schemaName: 'ConventionExtraction',
      sessionId,
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content:
            `Extract up to ${MAX_CANDIDATES} conventions. For each, copy a short snippet ` +
            'VERBATIM from one file as evidence and give that file path exactly as shown ' +
            '(the part after "file:"). confidence is 0..1.\n\n' +
            files,
        },
      ],
    });

    // Grounding gate: keep only candidates whose evidence really exists.
    const seen = new Set<string>();
    const kept = out.data.conventions
      .filter((c) => isGrounded(c, filesRead))
      .filter((c) => {
        const key = c.rule.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, MAX_CANDIDATES)
      .map((c) => ({
        rule: c.rule.trim(),
        evidencePath: c.evidence_path,
        evidenceSnippet: c.evidence_snippet,
        confidence: clampConfidence(c.confidence),
      }));

    await this.container.db.transaction((tx) =>
      this.repo.replaceCandidates(workspaceId, repoId, kept, tx),
    );
    return this.list(workspaceId, repoId);
  }

  /** "Edit first". Editing an ACCEPTED rule also rebuilds repo-conventions (same tx). */
  async updateRule(workspaceId: string, id: string, rule: string): Promise<ConventionCandidate> {
    const text = rule.trim();
    if (text.length === 0) throw new ValidationError('The rule cannot be empty');
    const row = await this.container.db.transaction(async (tx) => {
      const updated = await this.repo.updateRule(workspaceId, id, text, tx);
      if (!updated) throw new NotFoundError('Convention not found');
      if (updated.accepted) await this.rebuildSkill(workspaceId, `Edited: ${text}`, tx);
      return updated;
    });
    return toConventionDto(row);
  }

  /** Reject. Removing an ACCEPTED rule also rebuilds repo-conventions (same tx). */
  async reject(workspaceId: string, id: string): Promise<{ ok: true }> {
    await this.container.db.transaction(async (tx) => {
      const existing = await this.repo.getById(workspaceId, id, tx);
      if (!existing) throw new NotFoundError('Convention not found');
      await this.repo.deleteById(workspaceId, id, tx);
      if (existing.accepted) await this.rebuildSkill(workspaceId, `Removed: ${existing.rule}`, tx);
    });
    return { ok: true };
  }

  /**
   * Accept — ONE transaction: mark it accepted, then rebuild the
   * `repo-conventions` skill from ALL accepted conventions of the workspace
   * (grouped by repo). Either both happen or neither does.
   */
  async accept(workspaceId: string, id: string): Promise<ConventionAcceptResult> {
    return this.container.db.transaction(async (tx) => {
      const existing = await this.repo.getById(workspaceId, id, tx);
      if (!existing) throw new NotFoundError('Convention not found');
      const row = existing.accepted ? existing : await this.repo.setAccepted(workspaceId, id, tx);
      if (!row) throw new NotFoundError('Convention not found');
      const skill = await this.rebuildSkill(workspaceId, `Accepted: ${row.rule}`, tx);
      return {
        convention: toConventionDto(row),
        skill_id: skill.id,
        skill_name: skill.name,
        skill_version: skill.version,
      };
    });
  }

  /** Rebuild repo-conventions from the CURRENT accepted set (inside the caller's tx). */
  private async rebuildSkill(workspaceId: string, note: string, tx: Tx) {
    const accepted = await this.repo.listAccepted(workspaceId, tx);
    const groups = new Map<string, { rule: string; evidencePath: string | null }[]>();
    for (const a of accepted) {
      const list = groups.get(a.repo) ?? [];
      list.push({ rule: a.rule, evidencePath: a.evidencePath });
      groups.set(a.repo, list);
    }
    return this.container.skills.upsertExtracted(
      workspaceId,
      {
        name: CONVENTIONS_SKILL_NAME,
        description: 'House conventions extracted from the repository and accepted in Conventions.',
        body: buildConventionsSkillBody([...groups].map(([repo, rules]) => ({ repo, rules }))),
        evidenceFiles: [...new Set(accepted.map((a) => a.evidencePath).filter((p): p is string => !!p))],
        note,
      },
      tx,
    );
  }
}
