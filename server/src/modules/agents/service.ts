import type { Container } from '../../platform/container.js';
import type {
  Agent,
  AgentSkillLink,
  AgentVersion,
  CiFailOn,
  ModelInfo,
  Provider,
  ReviewStrategy,
} from '@devdigest/shared';
import { AgentsRepository } from './repository.js';
import { SKILL_LIMITS } from '@devdigest/shared';
import { NotFoundError, ValidationError } from '../../platform/errors.js';
import { isConfigChange, toAgentDto, toAgentVersionDto } from './helpers.js';

/**
 * A2 — agents service. Business logic for the Agents tab + Agent Editor.
 * Provider/model selection uses the LLM adapter's dynamic model list.
 *
 * An Agent = provider + model + system_prompt + linked skills + output_schema +
 * enabled. Config changes are versioned via `agent_versions` (repository).
 */

// Re-exported for backwards compatibility; implementation lives in ./helpers.
export { toAgentDto } from './helpers.js';

export interface CreateAgentInput {
  name: string;
  description?: string;
  provider: Provider;
  model: string;
  system_prompt: string;
  output_schema?: unknown;
  strategy?: ReviewStrategy;
  ci_fail_on?: CiFailOn;
  repo_intel?: boolean;
  enabled?: boolean;
}

export interface UpdateAgentInput {
  name?: string;
  description?: string;
  provider?: Provider;
  model?: string;
  system_prompt?: string;
  output_schema?: unknown;
  strategy?: ReviewStrategy;
  ci_fail_on?: CiFailOn;
  repo_intel?: boolean;
  enabled?: boolean;
}

export class AgentsService {
  private repo: AgentsRepository;

  constructor(private container: Container) {
    this.repo = new AgentsRepository(container.db);
  }

  async list(workspaceId: string): Promise<Agent[]> {
    const [rows, counts] = await Promise.all([
      this.repo.list(workspaceId),
      this.repo.skillCounts(workspaceId),
    ]);
    return rows.map((r) => ({ ...toAgentDto(r), skill_count: counts.get(r.id) ?? 0 }));
  }

  async get(workspaceId: string, id: string): Promise<Agent | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    return row ? toAgentDto(row) : undefined;
  }

  /** Delete an agent (and its versions/skill-links, via cascade). */
  async delete(workspaceId: string, id: string): Promise<boolean> {
    return this.repo.deleteById(workspaceId, id);
  }

  async create(workspaceId: string, input: CreateAgentInput, userId?: string): Promise<Agent> {
    const row = await this.container.db.transaction((tx) => this.repo.insert({
      workspaceId,
      name: input.name,
      description: input.description,
      provider: input.provider,
      model: input.model,
      systemPrompt: input.system_prompt,
      outputSchema: input.output_schema,
      ...(input.strategy !== undefined ? { strategy: input.strategy } : {}),
      ...(input.ci_fail_on !== undefined ? { ciFailOn: input.ci_fail_on } : {}),
      ...(input.repo_intel !== undefined ? { repoIntel: input.repo_intel } : {}),
      enabled: input.enabled,
      createdBy: userId ?? null,
    }, tx));
    return toAgentDto(row);
  }

  async update(
    workspaceId: string,
    id: string,
    patch: UpdateAgentInput,
  ): Promise<Agent | undefined> {
    const dbPatch = {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.provider !== undefined ? { provider: patch.provider } : {}),
      ...(patch.model !== undefined ? { model: patch.model } : {}),
      ...(patch.system_prompt !== undefined ? { systemPrompt: patch.system_prompt } : {}),
      ...(patch.output_schema !== undefined ? { outputSchema: patch.output_schema } : {}),
      ...(patch.strategy !== undefined ? { strategy: patch.strategy } : {}),
      ...(patch.ci_fail_on !== undefined ? { ciFailOn: patch.ci_fail_on } : {}),
      ...(patch.repo_intel !== undefined ? { repoIntel: patch.repo_intel } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    };
    // One transaction: apply the patch, then (only for a config change — not a
    // bare enabled toggle) bump the version atomically + snapshot.
    const row = await this.container.db.transaction(async (tx) => {
      const existing = await this.repo.getById(workspaceId, id, tx);
      if (!existing) return undefined;
      const patched = await this.repo.applyPatch(workspaceId, id, dbPatch, tx);
      if (!patched) return undefined;
      if (!isConfigChange(existing, dbPatch)) return patched;
      return this.repo.bumpVersionAndSnapshot(tx, workspaceId, id);
    });
    return row ? toAgentDto(row) : undefined;
  }

  /**
   * Config history for an agent, newest version first. Workspace-scoped: returns
   * undefined when the agent isn't in this workspace (the route maps that to 404)
   * so version snapshots can't be read across tenants.
   */
  async listVersions(workspaceId: string, agentId: string): Promise<AgentVersion[] | undefined> {
    const agent = await this.repo.getById(workspaceId, agentId);
    if (!agent) return undefined;
    const rows = await this.repo.listVersions(agentId);
    return rows.map(toAgentVersionDto);
  }

  /**
   * A single config snapshot for an agent. Returns undefined when the agent isn't
   * in this workspace OR that version was never recorded (route → 404).
   */
  async getVersion(
    workspaceId: string,
    agentId: string,
    version: number,
  ): Promise<AgentVersion | undefined> {
    const agent = await this.repo.getById(workspaceId, agentId);
    if (!agent) return undefined;
    const row = await this.repo.getVersion(agentId, version);
    return row ? toAgentVersionDto(row) : undefined;
  }

  /** Linked skills for an agent as AgentSkillLink[] (ordered). */
  async skillLinks(agentId: string): Promise<AgentSkillLink[]> {
    const links = await this.repo.linkedSkills(agentId);
    return links.map((l) => ({ agent_id: agentId, skill_id: l.skill.id, order: l.order }));
  }

  /**
   * Set / reorder the agent's linked skills (replaces the whole set, order =
   * index). Validates: no duplicates (422), at most MAX_SKILLS_PER_AGENT (422),
   * every id owned by this workspace (404). Replacing the links and bumping the
   * agent version + snapshot happen in ONE transaction.
   */
  async setSkills(
    workspaceId: string,
    agentId: string,
    skillIds: string[],
  ): Promise<AgentSkillLink[] | undefined> {
    if (new Set(skillIds).size !== skillIds.length) {
      throw new ValidationError('skill_ids contains duplicates');
    }
    if (skillIds.length > SKILL_LIMITS.MAX_SKILLS_PER_AGENT) {
      throw new ValidationError(
        `An agent can link at most ${SKILL_LIMITS.MAX_SKILLS_PER_AGENT} skills`,
      );
    }
    const ok = await this.container.db.transaction(async (tx) => {
      const agent = await this.repo.getById(workspaceId, agentId, tx);
      if (!agent) return false;
      const owned = await this.repo.countOwnedSkills(workspaceId, skillIds, tx);
      if (owned !== skillIds.length) throw new NotFoundError('Skill not found');
      await this.repo.setSkills(agentId, skillIds, tx);
      await this.repo.bumpVersionAndSnapshot(tx, workspaceId, agentId);
      return true;
    });
    return ok ? this.skillLinks(agentId) : undefined;
  }

  /** Link a single skill (append or set order) — additive to existing links. */
  async linkSkill(
    workspaceId: string,
    agentId: string,
    skillId: string,
    order?: number,
  ): Promise<AgentSkillLink[] | undefined> {
    const ok = await this.container.db.transaction(async (tx) => {
      const agent = await this.repo.getById(workspaceId, agentId, tx);
      if (!agent) return false;
      if ((await this.repo.countOwnedSkills(workspaceId, [skillId], tx)) !== 1) {
        throw new NotFoundError('Skill not found');
      }
      const existing = await this.repo.linkedSkills(agentId, tx);
      const alreadyLinked = existing.some((l) => l.skill.id === skillId);
      if (!alreadyLinked && existing.length >= SKILL_LIMITS.MAX_SKILLS_PER_AGENT) {
        throw new ValidationError(
          `An agent can link at most ${SKILL_LIMITS.MAX_SKILLS_PER_AGENT} skills`,
        );
      }
      await this.repo.linkSkill(agentId, skillId, order ?? existing.length, tx);
      await this.repo.bumpVersionAndSnapshot(tx, workspaceId, agentId);
      return true;
    });
    return ok ? this.skillLinks(agentId) : undefined;
  }

  /**
   * Dynamic model list from the provider adapter's /models. Degrades gracefully
   * to [] if the provider key is not configured (the editor still renders).
   */
  async listModels(provider: Provider): Promise<ModelInfo[]> {
    try {
      const llm = await this.container.llm(provider);
      return await llm.listModels();
    } catch {
      return [];
    }
  }
}
