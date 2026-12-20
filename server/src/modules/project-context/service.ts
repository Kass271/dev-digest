import {
  PROJECT_CONTEXT_LIMITS,
  type AgentContextRow,
  type ContextBudgetExceeded,
  type GitClient,
  type ProjectContextAttachments,
  type ProjectContextTrace,
  type ProjectDocumentContent,
  type ProjectDocumentList,
  type RepoRef,
  type SkillContextRow,
} from '@devdigest/shared';
import {
  AppError,
  ConflictError,
  ExternalServiceError,
  NotFoundError,
} from '../../platform/errors.js';
import { CHAR_CACHE_MAX_ENTRIES, READ_CONCURRENCY } from './constants.js';
import {
  briefDocumentOrder,
  comparePaths,
  effectiveContexts,
  isMarkdownPath,
  limitList,
  pathError,
  sizeOf,
  sourceLabel,
  usedByCounts,
} from './helpers.js';
import type { ProjectContextRepository } from './repository.js';

export interface ProjectContextDeps {
  repo: Pick<ProjectContextRepository, keyof ProjectContextRepository>;
  git: Pick<GitClient, 'listFiles' | 'currentHead'>;
  /** Contained read of a repo-relative file; null = refused, missing or too large. */
  read: (clonePath: string, rel: string) => Promise<string | null>;
  /** Changes when the file's content may have; null = nothing to read there. */
  version: (clonePath: string, rel: string) => Promise<string | null>;
  /** False only when there is no git clone at the path. */
  cloneExists: (clonePath: string) => Promise<boolean>;
}

export interface ContextRepo {
  id: string;
  owner: string;
  name: string;
  clonePath: string | null;
}

export interface RunProjectContext {
  /** null = the repository has no clone, or nothing is attached. */
  commitSha: string | null;
  docs: { path: string; text: string; viaAgent: boolean; viaSkills: string[] }[];
  skipped: ProjectContextTrace['skipped'];
}

export interface BriefProjectContext {
  /** null = the repository has no clone, or nothing is attached. */
  commitSha: string | null;
  docs: { path: string; text: string }[];
  skipped: ProjectContextTrace['skipped'];
}

interface Clone {
  clonePath: string;
  ref: RepoRef;
  /** Every tracked Markdown path, sorted. */
  tracked: string[];
}

/** Attachments of one repository, grouped by target, each in attachment order. */
interface Attachments {
  agentOwn: Map<string, string[]>;
  skillOwn: Map<string, string[]>;
  links: { agentId: string; agentName: string; skillId: string; skillName: string }[];
}

type Target = { kind: 'agent' | 'skill'; id: string };

/**
 * Project context: which Markdown documents a repository has, which are attached
 * to agents and skills, and what a review run gets. Paths are checked for syntax
 * and tracked membership before any file is opened.
 */
export class ProjectContextService {
  /** Character counts by file, each valid for one version of that file. */
  private charCache = new Map<string, { version: string; chars: number }>();

  constructor(private deps: ProjectContextDeps) {}

  async listDocuments(workspaceId: string, repoId: string): Promise<ProjectDocumentList> {
    const clone = await this.requireClone(await this.requireRepo(workspaceId, repoId));
    const commitSha = await this.deps.git.currentHead(clone.ref);
    const { paths, truncated } = limitList(clone.tracked);
    const chars = await this.sizes(clone, paths);
    const usedBy = usedByCounts(effectiveContexts(await this.attachments(workspaceId, repoId)));
    return {
      commit_sha: commitSha,
      truncated,
      documents: paths.map((path) => ({
        path,
        chars: chars.get(path) ?? null,
        source: sourceLabel(path),
        used_by_agents: usedBy.get(path) ?? 0,
      })),
    };
  }

  async getDocument(
    workspaceId: string,
    repoId: string,
    path: string,
  ): Promise<ProjectDocumentContent> {
    const repo = await this.requireRepo(workspaceId, repoId);
    if (pathError(path)) throw invalidPath(path);
    const clone = await this.requireClone(repo);
    if (!clone.tracked.includes(path)) throw documentNotFound(path);
    const commitSha = await this.deps.git.currentHead(clone.ref);
    const text = await this.deps.read(clone.clonePath, path);
    if (text === null) throw documentNotFound(path);
    return { path, commit_sha: commitSha, chars: text.length, text };
  }

  async getAttachments(workspaceId: string, repoId: string): Promise<ProjectContextAttachments> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const clone = await this.openClone(repo);
    const attachments = await this.attachments(workspaceId, repoId);
    const commitSha = clone ? await this.deps.git.currentHead(clone.ref) : null;
    const current = new Set(clone ? limitList(clone.tracked).paths : []);
    const effective = effectiveContexts(attachments);
    const attached = [...attachments.agentOwn.values(), ...attachments.skillOwn.values()].flat();
    const chars = clone
      ? await this.sizes(
          clone,
          [...new Set(attached)].filter((p) => current.has(p)),
        )
      : new Map<string, number | null>();
    const missing = (paths: string[]) => (clone ? paths.filter((p) => !current.has(p)) : []);

    return {
      commit_sha: commitSha,
      agents: [...attachments.agentOwn].map(([agentId, own]) => {
        const size = sizeOf(effective.get(agentId)?.keys() ?? [], chars);
        return {
          agent_id: agentId,
          paths: own,
          missing_paths: missing(own),
          effective_chars: size.chars,
          effective_count: size.count,
        };
      }),
      skills: [...attachments.skillOwn].map(([skillId, own]) => ({
        skill_id: skillId,
        paths: own,
        missing_paths: missing(own),
        chars: sizeOf(own, chars).chars,
      })),
    };
  }

  async saveAgent(
    workspaceId: string,
    repoId: string,
    agentId: string,
    paths: string[],
  ): Promise<AgentContextRow> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const agent = await this.deps.repo.findAgent(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    await this.validate(workspaceId, repo, { kind: 'agent', id: agentId }, paths, agent.name);
    await this.deps.repo.replaceAgentAttachments(workspaceId, repoId, agentId, paths);

    const all = await this.getAttachments(workspaceId, repoId);
    const row = all.agents.find((r) => r.agent_id === agentId);
    if (row) return row;
    // Nothing of its own left: the skills' documents still count.
    const size = await this.effectiveSize(workspaceId, repo, agentId);
    return {
      agent_id: agentId,
      paths: [],
      missing_paths: [],
      effective_chars: size.chars,
      effective_count: size.count,
    };
  }

  async saveSkill(
    workspaceId: string,
    repoId: string,
    skillId: string,
    paths: string[],
  ): Promise<SkillContextRow> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const skill = await this.deps.repo.findSkill(workspaceId, skillId);
    if (!skill) throw new NotFoundError('Skill not found');
    await this.validate(workspaceId, repo, { kind: 'skill', id: skillId }, paths, skill.name);
    await this.deps.repo.replaceSkillAttachments(workspaceId, repoId, skillId, paths);

    const all = await this.getAttachments(workspaceId, repoId);
    return (
      all.skills.find((r) => r.skill_id === skillId) ?? {
        skill_id: skillId,
        paths: [],
        missing_paths: [],
        chars: 0,
      }
    );
  }

  /**
   * The documents one review run sends, in effective order: the agent's own
   * attachments, then those of `effectiveSkills` in that order. A document that
   * cannot be read is reported in `skipped`, never thrown.
   */
  async resolveForRun(
    workspaceId: string,
    repo: ContextRepo,
    agentId: string,
    effectiveSkills: { id: string; name: string }[],
  ): Promise<RunProjectContext> {
    const own = await this.deps.repo.agentAttachmentsForAgent(workspaceId, repo.id, agentId);
    const skillRows = await this.deps.repo.skillAttachments(workspaceId, repo.id);
    const effective = effectiveContexts({
      agentOwn: groupByTarget(own),
      skillOwn: groupByTarget(skillRows),
      links: effectiveSkills.map((s) => ({ agentId, skillId: s.id, skillName: s.name })),
    });
    const docs = effective.get(agentId);
    if (!docs) return { commitSha: null, docs: [], skipped: [] };

    const read = await this.readAttached(repo, [...docs.keys()]);
    return {
      ...read,
      docs: read.docs.map((doc) => ({ ...doc, ...docs.get(doc.path)! })),
    };
  }

  /**
   * Every document attached in the repository, to any agent or skill, in the
   * order a brief uses (`briefDocumentOrder`). Never throws for a document that
   * cannot be read.
   */
  async resolveForBrief(workspaceId: string, repo: ContextRepo): Promise<BriefProjectContext> {
    const [attachments, agents, skills] = await Promise.all([
      this.attachments(workspaceId, repo.id),
      this.deps.repo.listAgents(workspaceId),
      this.deps.repo.skillsWithAttachments(workspaceId, repo.id),
    ]);
    const paths = briefDocumentOrder(
      agents,
      effectiveContexts(attachments),
      skills.map((s) => ({ ...s, paths: attachments.skillOwn.get(s.id) ?? [] })),
      new Set(attachments.links.map((l) => l.skillId)),
    );
    if (paths.length === 0) return { commitSha: null, docs: [], skipped: [] };
    return this.readAttached(repo, paths);
  }

  // ---- internals ----------------------------------------------------------

  private async requireRepo(workspaceId: string, repoId: string): Promise<ContextRepo> {
    const repo = await this.deps.repo.findRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  private async openClone(repo: ContextRepo): Promise<Clone | null> {
    if (!repo.clonePath) return null;
    const ref = { owner: repo.owner, name: repo.name };
    try {
      const files = await this.deps.git.listFiles(ref);
      return {
        clonePath: repo.clonePath,
        ref,
        tracked: files.filter(isMarkdownPath).sort(comparePaths),
      };
    } catch (err) {
      // Only a missing clone is "not cloned"; any other git failure surfaces.
      if (!(await this.deps.cloneExists(repo.clonePath))) return null;
      // The git message can name server paths: it goes to the log, not the client.
      throw new ExternalServiceError('Could not read the repository clone', undefined, {
        cause: err,
      });
    }
  }

  private async requireClone(repo: ContextRepo): Promise<Clone> {
    const clone = await this.openClone(repo);
    if (!clone) throw new ConflictError('repo_not_cloned', 'Repository has no clone');
    return clone;
  }

  /** Reads attached documents in the given order; only tracked Markdown is opened. */
  private async readAttached(repo: ContextRepo, paths: string[]): Promise<BriefProjectContext> {
    const clone = await this.openClone(repo);
    if (!clone) {
      return {
        commitSha: null,
        docs: [],
        skipped: paths.map((path) => ({ path, reason: 'not_cloned' as const })),
      };
    }

    // The SHA is read before the files.
    const result: BriefProjectContext = {
      commitSha: await this.deps.git.currentHead(clone.ref),
      docs: [],
      skipped: [],
    };
    const tracked = new Set(clone.tracked);
    for (const path of paths) {
      const text = tracked.has(path) ? await this.deps.read(clone.clonePath, path) : null;
      if (text === null) result.skipped.push({ path, reason: 'missing' });
      else result.docs.push({ path, text });
    }
    return result;
  }

  private async sizes(clone: Clone, paths: string[]): Promise<Map<string, number | null>> {
    const result = new Map<string, number | null>();
    for (let i = 0; i < paths.length; i += READ_CONCURRENCY) {
      await Promise.all(
        paths.slice(i, i + READ_CONCURRENCY).map(async (path) => {
          result.set(path, await this.charCount(clone.clonePath, path));
        }),
      );
    }
    return result;
  }

  /** The file is read only when its version differs from the counted one. */
  private async charCount(clonePath: string, path: string): Promise<number | null> {
    const key = `${clonePath}\0${path}`;
    // Taken before the read, so a change during the read is re-counted next time.
    const version = await this.deps.version(clonePath, path);
    if (version === null) return null;
    const cached = this.charCache.get(key);
    if (cached?.version === version) return cached.chars;

    const chars = (await this.deps.read(clonePath, path))?.length;
    if (chars === undefined) return null;
    this.charCache.delete(key);
    this.charCache.set(key, { version, chars });
    if (this.charCache.size > CHAR_CACHE_MAX_ENTRIES) {
      this.charCache.delete(this.charCache.keys().next().value!);
    }
    return chars;
  }

  private async attachments(workspaceId: string, repoId: string): Promise<Attachments> {
    const [agentRows, skillRows, links] = await Promise.all([
      this.deps.repo.agentAttachments(workspaceId, repoId),
      this.deps.repo.skillAttachments(workspaceId, repoId),
      this.deps.repo.effectiveLinks(workspaceId),
    ]);
    return { agentOwn: groupByTarget(agentRows), skillOwn: groupByTarget(skillRows), links };
  }

  private async effectiveSize(workspaceId: string, repo: ContextRepo, agentId: string) {
    const clone = await this.openClone(repo);
    if (!clone) return { chars: 0, count: 0 };
    const effective = effectiveContexts(await this.attachments(workspaceId, repo.id));
    const paths = [...(effective.get(agentId)?.keys() ?? [])];
    const current = new Set(limitList(clone.tracked).paths);
    const chars = await this.sizes(
      clone,
      paths.filter((p) => current.has(p)),
    );
    return sizeOf(paths, chars);
  }

  /**
   * Save rules, in order: invalid_path, duplicate_paths, unknown_document,
   * document_unreadable, context_budget_exceeded. An empty set is always allowed.
   */
  private async validate(
    workspaceId: string,
    repo: ContextRepo,
    target: Target,
    paths: string[],
    targetName: string,
  ): Promise<void> {
    if (paths.length === 0) return;

    const invalid = paths.find((p) => pathError(p));
    if (invalid !== undefined) throw invalidPath(invalid);
    if (new Set(paths).size !== paths.length) {
      throw new AppError('duplicate_paths', 'A document is listed twice', 422);
    }

    const clone = await this.requireClone(repo);
    const current = new Set(limitList(clone.tracked).paths);
    const unknown = paths.filter((p) => !current.has(p));
    if (unknown.length > 0) {
      throw new AppError('unknown_document', 'Not a document of this repository', 422, {
        paths: unknown,
      });
    }

    const chars = await this.sizes(clone, paths);
    const unreadable = paths.find((p) => chars.get(p) === null);
    if (unreadable !== undefined) {
      throw new AppError('document_unreadable', 'Document is too large or unreadable', 422, {
        path: unreadable,
      });
    }

    const attachments = await this.attachments(workspaceId, repo.id);
    const own = target.kind === 'agent' ? attachments.agentOwn : attachments.skillOwn;
    own.set(target.id, paths);
    const effective = effectiveContexts(attachments);

    // Sizes of the documents already attached elsewhere.
    const others = [...effective.values()].flatMap((docs) => [...docs.keys()]);
    const extra = [...new Set(others)].filter((p) => current.has(p) && !chars.has(p));
    for (const [path, size] of await this.sizes(clone, extra)) chars.set(path, size);

    const check = (set: Iterable<string>, agent: { id: string; name: string } | null) => {
      const total = sizeOf(set, chars).chars;
      const limit = PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL;
      if (total <= limit) return;
      const details: ContextBudgetExceeded = {
        agent_id: agent?.id ?? null,
        agent_name: agent?.name ?? null,
        chars: total,
        limit,
      };
      throw new AppError(
        'context_budget_exceeded',
        `Project context would be ${total} characters; the limit is ${limit}`,
        422,
        details,
      );
    };

    if (target.kind === 'agent') {
      check(effective.get(target.id)?.keys() ?? [], { id: target.id, name: targetName });
      return;
    }
    check(paths, null);
    const users = attachments.links
      .filter((l) => l.skillId === target.id)
      .sort((a, b) => comparePaths(a.agentName, b.agentName));
    for (const user of users) {
      check(effective.get(user.agentId)?.keys() ?? [], { id: user.agentId, name: user.agentName });
    }
  }
}

function groupByTarget(rows: { targetId: string; path: string }[]): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const { targetId, path } of rows) {
    const paths = grouped.get(targetId);
    if (paths) paths.push(path);
    else grouped.set(targetId, [path]);
  }
  return grouped;
}

function invalidPath(path: string): AppError {
  return new AppError('invalid_path', 'Invalid document path', 422, { path });
}

function documentNotFound(path: string): AppError {
  return new AppError('document_not_found', 'Document not found', 404, { path });
}
