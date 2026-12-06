import { ApiError, type DevDigestApi } from '../api/client.js';
import type { AgentDto, PrMetaDto, RepoDto } from '../api/schemas.js';
import { READ_CACHE_TTL_MS } from '../config.js';
import { errors } from '../errors.js';

/**
 * Turns the flat tool arguments (repo "owner/name", PR number, agent name/id)
 * into API ids. Read tools may use a short TTL cache; the write path passes
 * `fresh: true`, which always re-lists PRs — `GET /repos/:id/pulls` is the only
 * route that updates `head_sha` (plan C-1) — and refreshes the cache with it.
 */

interface Cached<T> {
  value: T;
  at: number;
}

export interface ResolverOptions {
  ttlMs?: number;
  now?: () => number;
}

export class Resolver {
  private repos: Cached<RepoDto[]> | undefined;
  private readonly pulls = new Map<string, Cached<PrMetaDto[]>>();
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(
    private readonly api: DevDigestApi,
    opts: ResolverOptions = {},
  ) {
    this.ttlMs = opts.ttlMs ?? READ_CACHE_TTL_MS;
    this.now = opts.now ?? Date.now;
  }

  async resolveRepo(repo: string, signal?: AbortSignal): Promise<RepoDto> {
    const wanted = repo.toLowerCase();
    const find = (list: RepoDto[]) => list.find((r) => r.full_name.toLowerCase() === wanted);

    const cached = this.fresh(this.repos);
    if (cached) {
      const hit = find(cached);
      if (hit) return hit;
    }
    // Cache miss or unknown name: the repo may have been imported since — list again once.
    const list = await this.api.listRepos(signal);
    this.repos = { value: list, at: this.now() };
    const hit = find(list);
    if (!hit) throw errors.repoNotFound(repo, list.map((r) => r.full_name));
    return hit;
  }

  async resolvePr(
    repo: RepoDto,
    pr: number,
    opts: { fresh?: boolean; signal?: AbortSignal | undefined } = {},
  ): Promise<PrMetaDto> {
    if (!opts.fresh) {
      const cached = this.fresh(this.pulls.get(repo.id));
      const hit = cached?.find((p) => p.number === pr);
      if (hit) return hit;
    }
    let list: PrMetaDto[];
    try {
      list = await this.api.listPulls(repo.id, opts.signal);
    } catch (err) {
      if (err instanceof ApiError && err.isNotFound) {
        // The repo vanished since we cached it: forget everything about it.
        this.repos = undefined;
        this.pulls.delete(repo.id);
        throw errors.repoNotFound(repo.full_name, []);
      }
      throw err;
    }
    this.pulls.set(repo.id, { value: list, at: this.now() });
    const hit = list.find((p) => p.number === pr);
    if (!hit) throw errors.prNotFound(pr, repo.full_name, list);
    return hit;
  }

  private fresh<T>(entry: Cached<T> | undefined): T | undefined {
    return entry && this.now() - entry.at < this.ttlMs ? entry.value : undefined;
  }
}

export type AgentTarget = { kind: 'one'; agent: AgentDto } | { kind: 'all'; agents: AgentDto[] };

/** `agent` = id, case-insensitive name, or "all" (enabled agents only). */
export function resolveAgent(agents: readonly AgentDto[], agent: string): AgentTarget {
  const wanted = agent.trim();
  if (wanted.toLowerCase() === 'all') {
    const enabled = agents.filter((a) => a.enabled);
    if (enabled.length === 0) throw errors.noEnabledAgents();
    return { kind: 'all', agents: enabled };
  }
  const byId = agents.find((a) => a.id === wanted);
  const matches = byId ? [byId] : agents.filter((a) => a.name.toLowerCase() === wanted.toLowerCase());
  if (matches.length === 0) throw errors.agentNotFound(wanted);
  if (matches.length > 1) throw errors.agentAmbiguous(wanted, matches);
  const [match] = matches as [AgentDto];
  if (!match.enabled) throw errors.agentDisabled(match.name);
  return { kind: 'one', agent: match };
}

/** Name or id filter for read tools: disabled agents are fine to read. */
export function matchAgentFilter(agents: readonly AgentDto[], agent: string): AgentDto {
  const wanted = agent.trim();
  const byId = agents.find((a) => a.id === wanted);
  const matches = byId ? [byId] : agents.filter((a) => a.name.toLowerCase() === wanted.toLowerCase());
  if (matches.length === 0) throw errors.agentNotFound(wanted);
  if (matches.length > 1) throw errors.agentAmbiguous(wanted, matches);
  return matches[0] as AgentDto;
}
