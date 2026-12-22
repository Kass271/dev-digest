import type {
  AuthProvider,
  SecretsProvider,
  GitHubClient,
  GitClient,
  CodeIndex,
  Embedder,
  LLMProvider,
} from '@devdigest/shared';
import type { AppConfig } from './config.js';
import type { Db } from '../db/client.js';
import { JobRunner } from './jobs.js';
import { runBus, type RunBus } from './sse.js';
import { LocalSecretsProvider } from '../adapters/secrets/local.js';
import { LocalNoAuthProvider } from '../adapters/auth/local.js';
import { OctokitGitHubClient } from '../adapters/github/octokit.js';
import { SimpleGitClient } from '../adapters/git/simple-git.js';
import { RipgrepCodeIndex } from '../adapters/codeindex/ripgrep.js';
import { OpenAIProvider } from '../adapters/llm/openai.js';
import { AnthropicProvider } from '../adapters/llm/anthropic.js';
import { OpenAIEmbedder } from '../adapters/embedder/openai.js';
import { OpenRouterProvider } from '@devdigest/reviewer-core';
import { estimateCost } from '../adapters/llm/pricing.js';
import { PriceBook } from './price-book.js';
import { ConfigError } from './errors.js';
import { AgentsRepository } from '../modules/agents/repository.js';
import { SkillsService } from '../modules/skills/service.js';
import { ReviewRepository } from '../modules/reviews/repository.js';
import { IntentRepository } from '../modules/intent/repository.js';
import { IntentService } from '../modules/intent/service.js';
import { SmartDiffService } from '../modules/smart-diff/service.js';
import { BlastService } from '../modules/blast/service.js';
import { ProjectContextRepository } from '../modules/project-context/repository.js';
import { ProjectContextService } from '../modules/project-context/service.js';
import {
  containedFileVersion,
  containedPathKind,
  listContainedRootNames,
  readContainedFile,
  readContainedHead,
} from './contained-read.js';
import { cloneExists } from './clone-exists.js';
import { resolveFeatureModel } from '../modules/settings/feature-models.js';
import { OnboardingRepository } from '../modules/onboarding/repository.js';
import { OnboardingService } from '../modules/onboarding/service.js';
import { RepoService } from '../modules/repos/service.js';
import { BriefRepository } from '../modules/brief/repository.js';
import { BriefService } from '../modules/brief/service.js';
import { EvalsRepository } from '../modules/evals/repository.js';
import { EvalCasesService } from '../modules/evals/service.js';
import { EvalRunExecutor } from '../modules/evals/run-executor.js';
import { EvalRunQueries } from '../modules/evals/run-queries.js';
import { EvalRunRepository } from '../modules/evals/run-repository.js';
import { EvalRunService } from '../modules/evals/run-service.js';
import type { EvalLogger } from '../modules/evals/ports.js';
import { fileSectionOf } from '../modules/evals/helpers.js';
import type { RepoIntel } from '../modules/repo-intel/types.js';
import { RepoIntelService } from '../modules/repo-intel/service.js';
import { type DepGraph, DepCruiseGraph } from '../adapters/depgraph/index.js';
import { type Tokenizer, TiktokenTokenizer } from '../adapters/tokenizer/index.js';

/**
 * DI container. One per app instance. Holds config, db, the JobRunner,
 * the SSE bus, and lazily-constructed adapters resolved through SecretsProvider.
 *
 * Tests construct a container with `overrides` to inject mock adapters; the
 * Services depend on these interfaces, not the concrete classes.
 */
export interface ContainerOverrides {
  secrets?: SecretsProvider;
  auth?: AuthProvider;
  github?: GitHubClient;
  git?: GitClient;
  codeIndex?: CodeIndex;
  embedder?: Embedder;
  /** Pre-built providers by id (skip key lookup). */
  llm?: Partial<Record<'openai' | 'anthropic' | 'openrouter', LLMProvider>>;
  /** repo-intel facade (T1.1+) — tests inject mock RepoIntel implementations. */
  repoIntel?: RepoIntel;
  /** repo-intel T3 adapters — only the indexer pipeline reads these. */
  depgraph?: DepGraph;
  tokenizer?: Tokenizer;
  /** Smart-diff service — route tests inject a fake. */
  smartDiff?: Pick<SmartDiffService, 'forPull'>;
  /** Blast-radius service — route tests inject a fake. */
  blast?: Pick<BlastService, 'forPull'>;
}

export class Container {
  readonly config: AppConfig;
  readonly db: Db;
  readonly secrets: SecretsProvider;
  readonly auth: AuthProvider;
  readonly jobs: JobRunner;
  readonly runBus: RunBus;

  private _git?: GitClient;
  private _github?: GitHubClient;
  private _codeIndex?: CodeIndex;
  private _embedder?: Embedder;
  private llmCache = new Map<string, LLMProvider>();

  // Shared repositories for cross-cutting entities (agents, reviews/pulls,
  // runs). Constructed here, in the composition root, so consuming modules use
  // `container.agentsRepo` instead of reaching into another module's folder.
  private _agentsRepo?: AgentsRepository;
  private _skills?: SkillsService;
  private _reviewRepo?: ReviewRepository;
  private _intent?: IntentService;
  private _smartDiff?: Pick<SmartDiffService, 'forPull'>;
  private _blast?: Pick<BlastService, 'forPull'>;
  private _projectContext?: ProjectContextService;
  private _onboarding?: OnboardingService;
  private _brief?: BriefService;
  private _evalsRepo?: EvalsRepository;
  private _evals?: EvalCasesService;
  private _evalRuns?: EvalRunService;
  /** Set by the app after construction; eval run logs carry ids and numbers only. */
  evalLogger?: EvalLogger;
  private _repoIntel?: RepoIntel;
  private _depgraph?: DepGraph;
  private _tokenizer?: Tokenizer;
  private _priceBook?: PriceBook;

  constructor(config: AppConfig, db: Db, private overrides: ContainerOverrides = {}) {
    this.config = config;
    this.db = db;
    this.secrets = overrides.secrets ?? new LocalSecretsProvider(config.secretsPath);
    this.auth = overrides.auth ?? new LocalNoAuthProvider(db);
    this.runBus = runBus;
    this.jobs = new JobRunner(db);
  }

  get git(): GitClient {
    if (this.overrides.git) return this.overrides.git;
    this._git ??= new SimpleGitClient(this.config.cloneDir, {
      getToken: () => this.secrets.get('GITHUB_TOKEN'),
    });
    return this._git;
  }

  get agentsRepo(): AgentsRepository {
    return (this._agentsRepo ??= new AgentsRepository(this.db));
  }

  /** Skills service facade — other modules (the review run) read skills here, never the repository. */
  get skills(): SkillsService {
    return (this._skills ??= new SkillsService(this));
  }

  get reviewRepo(): ReviewRepository {
    return (this._reviewRepo ??= new ReviewRepository(this.db));
  }

  /**
   * PR intent layer. Built here with NARROW deps (repo, github, llm, model
   * resolver) so the service never sees the container. The model is the
   * Settings override for `review_intent`, else the registry default.
   */
  get intent(): IntentService {
    return (this._intent ??= new IntentService({
      store: new IntentRepository(this.db),
      github: () => this.github(),
      llm: (provider) => this.llm(provider),
      resolveModel: (workspaceId) => resolveFeatureModel(this, workspaceId, 'review_intent'),
      countTokens: (text) => this.tokenizer.count(text),
    }));
  }

  /** Smart diff (role-grouped files). Reads through the review repository via a narrow port. */
  get smartDiff(): Pick<SmartDiffService, 'forPull'> {
    return this.overrides.smartDiff ?? (this._smartDiff ??= new SmartDiffService(this.reviewRepo));
  }

  /** Blast radius (callers of changed symbols). PR files via the review repository, callers via repo-intel. */
  get blast(): Pick<BlastService, 'forPull'> {
    return this.overrides.blast ?? (this._blast ??= new BlastService(this.reviewRepo, this.repoIntel));
  }

  /** Project context (repository documents attached to agents and skills). */
  get projectContext(): ProjectContextService {
    return (this._projectContext ??= new ProjectContextService({
      repo: new ProjectContextRepository(this.db),
      git: this.git,
      read: readContainedFile,
      version: containedFileVersion,
      cloneExists,
    }));
  }

  /**
   * Onboarding Tour. One instance per app, so the registry of running
   * generations is shared by every request.
   */
  get onboarding(): OnboardingService {
    if (this._onboarding) return this._onboarding;
    const repos = new RepoService(this);
    return (this._onboarding = new OnboardingService({
      store: new OnboardingRepository(this.db),
      getRepo: (workspaceId, repoId) => repos.get(workspaceId, repoId),
      repoIntel: this.repoIntel,
      resolveModel: (workspaceId) => resolveFeatureModel(this, workspaceId, 'onboarding'),
      llm: (provider) => this.llm(provider),
      countTokens: (text) => this.tokenizer.count(text),
      files: {
        readHead: readContainedHead,
        pathKind: containedPathKind,
        rootNames: listContainedRootNames,
      },
    }));
  }

  /**
   * PR Why + Risk Brief. One instance per app, so the registry of running
   * generations is shared by every request.
   */
  get brief(): BriefService {
    if (this._brief) return this._brief;
    const store = new BriefRepository(this.db);
    return (this._brief = new BriefService({
      store,
      pulls: this.reviewRepo,
      repo: (workspaceId, repoId) => store.findRepo(workspaceId, repoId),
      intent: async (workspaceId, prId) => {
        const { intent } = await this.intent.getForPull(workspaceId, prId);
        return (
          intent && {
            intent: intent.intent,
            in_scope: intent.in_scope,
            out_of_scope: intent.out_of_scope,
          }
        );
      },
      blast: (workspaceId, prId) => this.blast.forPull(workspaceId, prId),
      smartDiff: (workspaceId, prId) => this.smartDiff.forPull(workspaceId, prId),
      github: () => this.github(),
      docs: (workspaceId, repo) => this.projectContext.resolveForBrief(workspaceId, repo),
      resolveModel: (workspaceId) => resolveFeatureModel(this, workspaceId, 'risk_brief'),
      llm: (provider) => this.llm(provider),
      countTokens: (text) => this.tokenizer.count(text),
    }));
  }

  get evalsRepo(): EvalsRepository {
    return (this._evalsRepo ??= new EvalsRepository(this.db));
  }

  /** Eval cases (CRUD + draft from a finding), built with narrow ports. */
  get evals(): EvalCasesService {
    return (this._evals ??= new EvalCasesService({
      store: this.evalsRepo,
      fileDiff: (workspaceId, prId, path) => this.evalFileDiff(workspaceId, prId, path),
    }));
  }

  /** Eval runs (start, read, reaper); the executor and its store are wired here. */
  get evalRuns(): EvalRunService {
    if (this._evalRuns) return this._evalRuns;
    const logger: EvalLogger = {
      info: (o, m) => this.evalLogger?.info(o, m),
      warn: (o, m) => this.evalLogger?.warn(o, m),
      error: (o, m) => this.evalLogger?.error(o, m),
    };
    const store = new EvalRunRepository(this.db);
    return (this._evalRuns = new EvalRunService({
      queries: new EvalRunQueries(this.db),
      store,
      skills: (workspaceId, agentId) => this.skills.effectiveForAgent(workspaceId, agentId),
      executor: new EvalRunExecutor({
        store,
        resolveLlm: (provider) => this.llm(provider as 'openai' | 'anthropic' | 'openrouter'),
        logger,
        now: () => Date.now(),
      }),
      logger,
      now: () => new Date(),
    }));
  }

  /**
   * Unified diff text of one file of a PR: the stored `pr_files.patch` under a
   * synthetic header, else that file's section of `git diff base...head`. Empty when
   * neither is available (no patch, no clone, or the file is not in the PR).
   */
  private async evalFileDiff(workspaceId: string, prId: string, path: string): Promise<string> {
    const pull = await this.reviewRepo.getPull(workspaceId, prId);
    if (!pull) return '';
    const files = await this.reviewRepo.getPrFiles(prId);
    const stored = files.find((f) => f.path === path)?.patch;
    if (stored) return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${stored}`;
    const repo = await this.reviewRepo.getRepo(pull.repoId);
    if (!repo) return '';
    try {
      const diff = await this.git.diff({ owner: repo.owner, name: repo.name }, pull.base, pull.headSha);
      return fileSectionOf(diff.raw, path);
    } catch {
      return '';
    }
  }

  get codeIndex(): CodeIndex {
    if (this.overrides.codeIndex) return this.overrides.codeIndex;
    this._codeIndex ??= new RipgrepCodeIndex(this.git);
    return this._codeIndex;
  }

  /**
   * The repo-intel facade (T1.1). All higher-level features (reviews,
   * blast/onboarding migrations, phantom-gate) code against this interface.
   * Tests inject a mock via `ContainerOverrides.repoIntel`.
   */
  get repoIntel(): RepoIntel {
    if (this.overrides.repoIntel) return this.overrides.repoIntel;
    this._repoIntel ??= new RepoIntelService(this);
    return this._repoIntel;
  }

  /** Import-graph builder (dependency-cruiser). T3 indexer pipeline only. */
  get depgraph(): DepGraph {
    if (this.overrides.depgraph) return this.overrides.depgraph;
    this._depgraph ??= new DepCruiseGraph();
    return this._depgraph;
  }

  /** Token counter (js-tiktoken) for the repo-map budget search. */
  get tokenizer(): Tokenizer {
    if (this.overrides.tokenizer) return this.overrides.tokenizer;
    this._tokenizer ??= new TiktokenTokenizer();
    return this._tokenizer;
  }

  /**
   * Live OpenRouter pricing for cost attribution. The lister builds a bare
   * OpenRouter provider just for `/models` (no estimator needed) and degrades to
   * `[]` when no key is configured; the static `estimateCost` table is the
   * fallback for OpenAI/Anthropic and a cold/cold-failed cache.
   */
  get priceBook(): PriceBook {
    this._priceBook ??= new PriceBook(async () => {
      try {
        const key = await this.secrets.get('OPENROUTER_API_KEY');
        if (!key) return [];
        return await new OpenRouterProvider(key).listModels();
      } catch {
        return [];
      }
    }, estimateCost);
    return this._priceBook;
  }

  async github(): Promise<GitHubClient> {
    if (this.overrides.github) return this.overrides.github;
    if (this._github) return this._github;
    const token = await this.secrets.get('GITHUB_TOKEN');
    if (!token) throw new ConfigError('GITHUB_TOKEN is not configured');
    this._github = new OctokitGitHubClient(token);
    return this._github;
  }

  /** Resolve an LLM provider by id; constructs from the secret key, cached. */
  async llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    const cached = this.llmCache.get(id);
    if (cached) return cached;
    const provider = await this.buildLlm(id);
    this.llmCache.set(id, provider);
    return provider;
  }

  /**
   * S11 (security hardening) — a provider built from a CANDIDATE key,
   * neither read from nor written to the secrets store and not cached. Used
   * by "Test connection" so a typo is verified before it can overwrite a
   * working key.
   */
  async llmWithKey(id: 'openai' | 'anthropic' | 'openrouter', key: string): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    return this.buildLlm(id, key);
  }

  /** S11 — a GitHub client for a candidate token, not persisted or cached. */
  githubWithToken(token: string): GitHubClient {
    return this.overrides.github ?? new OctokitGitHubClient(token);
  }

  private async buildLlm(
    id: 'openai' | 'anthropic' | 'openrouter',
    keyOverride?: string,
  ): Promise<LLMProvider> {
    if (id === 'openai') {
      const key = keyOverride ?? (await this.secrets.get('OPENAI_API_KEY'));
      if (!key) throw new ConfigError('OPENAI_API_KEY is not configured');
      return new OpenAIProvider(key);
    }
    if (id === 'openrouter') {
      // Single OpenRouter provider lives in reviewer-core (shared with the CI
      // runner); inject the PriceBook so cost attribution uses LIVE OpenRouter
      // prices (with the static table as a fallback) rather than a hardcoded one.
      const key = keyOverride ?? (await this.secrets.get('OPENROUTER_API_KEY'));
      if (!key) throw new ConfigError('OPENROUTER_API_KEY is not configured');
      return new OpenRouterProvider(key, {
        estimateCost: (model, tokensIn, tokensOut) =>
          this.priceBook.estimate(model, tokensIn, tokensOut),
      });
    }
    const key = keyOverride ?? (await this.secrets.get('ANTHROPIC_API_KEY'));
    if (!key) throw new ConfigError('ANTHROPIC_API_KEY is not configured');
    return new AnthropicProvider(key);
  }

  async embedder(): Promise<Embedder> {
    // Injected embedders (tests) always win. Otherwise embeddings are gated by
    // config: when disabled we throw BEFORE constructing the OpenAI client, so
    // the app makes ZERO OpenAI requests. All callers wrap this in try/catch and
    // degrade gracefully (memory/RAG simply returns no hits).
    if (this.overrides.embedder) return this.overrides.embedder;
    if (!this.config.embeddingsEnabled) {
      throw new ConfigError('Embeddings are disabled (set EMBEDDINGS_ENABLED=true to enable memory/RAG)');
    }
    if (this._embedder) return this._embedder;
    const openai = await this.llm('openai');
    this._embedder = new OpenAIEmbedder(openai);
    return this._embedder;
  }

  /**
   * Drop cached provider clients so the next resolve picks up changed secrets.
   * Call after persisting a new API key/PAT via SecretsProvider.set.
   */
  invalidateSecretCaches(): void {
    this.llmCache.clear();
    this._github = undefined;
    this._embedder = undefined;
  }
}
