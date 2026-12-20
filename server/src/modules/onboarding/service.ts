import {
  ONBOARDING_LIMITS,
  OnboardingTour,
  type FeatureModelChoice,
  type LLMProvider,
  type OnboardingTourResponse,
  type Repo,
} from '@devdigest/shared';
import { sizeSection } from '@devdigest/reviewer-core';
import type {
  containedPathKind,
  listContainedRootNames,
  readContainedHead,
} from '../../platform/contained-read.js';
import { AppError, ConfigError, ConflictError, NotFoundError } from '../../platform/errors.js';
import { classifyLlmFailure, type LlmFailureReason } from '../../platform/llm-failure.js';
import { logPrompt, type PromptLogSink } from '../../platform/prompt-log.js';
import { withTimeout } from '../../platform/resilience.js';
import type { RepoIntel } from '../repo-intel/types.js';
import { NARRATIVE_SCHEMA_NAME, OnboardingNarrative, README_NAMES } from './constants.js';
import {
  attachNotes,
  boundInputs,
  clampDiagram,
  clampProse,
  extractDeclaredScripts,
  extractMakeTargets,
  flattenCriticalFiles,
  groundSteps,
  orderReadingPath,
  selectTasks,
  type BoundedInputs,
  type ManifestText,
  type ReadingPathFile,
} from './helpers.js';
import { buildOnboardingMessages } from './prompt.js';
import type { OnboardingStore } from './repository.js';
import { GenerationSlots } from './slots.js';

/** Narrow dependencies, wired in `platform/container.ts`: the service never sees the container. */
export interface OnboardingDeps {
  store: OnboardingStore;
  getRepo: (workspaceId: string, repoId: string) => Promise<Repo | undefined>;
  repoIntel: Pick<
    RepoIntel,
    'getIndexState' | 'getTopFilesByRank' | 'getFileRank' | 'getCriticalPaths' | 'getRepoMap'
  >;
  resolveModel: (workspaceId: string) => Promise<FeatureModelChoice>;
  llm: (provider: FeatureModelChoice['provider']) => Promise<LLMProvider>;
  countTokens: (text: string) => number;
  /** Clone reads; every one refuses paths that leave the clone. */
  files: {
    readHead: typeof readContainedHead;
    pathKind: typeof containedPathKind;
    rootNames: typeof listContainedRootNames;
  };
  now?: () => Date;
  llmTimeoutMs?: number;
  slots?: GenerationSlots;
}

/** The slice of a request (pino) logger the service uses. */
export interface OnboardingLog extends PromptLogSink {
  warn(obj: Record<string, unknown>, msg: string): void;
}

/** The LLM call failed. The client gets a generic message; `reason` is for the log only. */
class GenerationFailedError extends AppError {
  constructor(public readonly reason: LlmFailureReason) {
    super('onboarding_generation_failed', "Couldn't generate the onboarding tour.", 502);
  }
}

/** What the index gave for one generation. */
interface IndexInputs {
  indexedSha: string | null;
  filesIndexed: number | null;
  rankedPaths: string[];
  readingPath: ReadingPathFile[];
  criticalFiles: string[];
  repoMap: string;
}

/** What the outcome log line learns as the generation proceeds. */
interface Outcome {
  provider: string | null;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  droppedNotes: number;
  droppedSteps: number;
  droppedScopes: number;
}

const notIndexed = () =>
  new ConflictError('repo_not_indexed', 'This repository is not indexed yet.');

export class OnboardingService {
  private readonly now: () => Date;
  private readonly llmTimeoutMs: number;
  private readonly slots: GenerationSlots;

  constructor(private deps: OnboardingDeps) {
    this.now = deps.now ?? (() => new Date());
    this.llmTimeoutMs = deps.llmTimeoutMs ?? ONBOARDING_LIMITS.LLM_TIMEOUT_MS;
    this.slots = deps.slots ?? new GenerationSlots(() => this.now().getTime());
  }

  async getTour(workspaceId: string, repoId: string): Promise<OnboardingTourResponse> {
    await this.requireRepo(workspaceId, repoId);
    // Read the flag first: a generation that ends in between must not yield "done, old tour".
    const generating = this.slots.isActive(repoId);
    const stored = await this.deps.store.get(workspaceId, repoId);
    const parsed = OnboardingTour.safeParse(stored?.json);
    const tour = parsed.success && parsed.data.repo_id === repoId ? parsed.data : null;

    let indexChanged = false;
    if (tour?.indexed_sha) {
      const { lastIndexedSha } = await this.deps.repoIntel.getIndexState(repoId);
      indexChanged = Boolean(lastIndexedSha) && lastIndexedSha !== tour.indexed_sha;
    }
    return { tour, generating, index_changed: indexChanged };
  }

  /** One LLM request per call; the previous tour stays unless this one succeeds. */
  async generate(
    workspaceId: string,
    repoId: string,
    log: OnboardingLog,
  ): Promise<OnboardingTourResponse> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const token = this.slots.tryAcquire(repoId);
    if (!token) {
      throw new ConflictError(
        'onboarding_in_progress',
        'A tour is already being generated for this repository.',
      );
    }
    try {
      return await this.runGeneration(workspaceId, repo, token, log);
    } finally {
      this.slots.release(repoId, token);
    }
  }

  // ---------------------------------------------------------------- internals

  private async requireRepo(workspaceId: string, repoId: string): Promise<Repo> {
    const repo = await this.deps.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  private async runGeneration(
    workspaceId: string,
    repo: Repo,
    token: symbol,
    log: OnboardingLog,
  ): Promise<OnboardingTourResponse> {
    const startedAt = this.now().getTime();
    const clone = repo.clone_path;
    if (!clone) throw notIndexed();
    const index = await this.readIndex(repo.id);
    const bounded = await this.readInputs(clone, index);

    const outcome: Outcome = {
      provider: null,
      model: null,
      tokensIn: null,
      tokensOut: null,
      costUsd: null,
      droppedNotes: 0,
      droppedSteps: 0,
      droppedScopes: 0,
    };
    const line = (event: 'onboarding.generated' | 'onboarding.failed') => ({
      event,
      repoId: repo.id,
      durationMs: this.now().getTime() - startedAt,
      ...outcome,
    });

    try {
      const choice = await this.deps.resolveModel(workspaceId);
      outcome.provider = choice.provider;
      outcome.model = choice.model;
      const narrative = await this.askModel(choice, repo.full_name, bounded, outcome, log);
      const tour = await this.buildTour(repo.id, clone, choice, index, bounded, narrative, outcome);

      // A result that outlived its slot is late: never store it over a newer one.
      if (!this.slots.owns(repo.id, token)) throw new GenerationFailedError('timeout');
      const stored = await this.deps.store.upsert(
        workspaceId,
        repo.id,
        tour,
        new Date(tour.generated_at),
      );
      if (!stored) throw new NotFoundError('Repository not found');

      log.info(line('onboarding.generated'), 'onboarding tour generated');
      return { tour, generating: false, index_changed: false };
    } catch (err) {
      const reason =
        err instanceof GenerationFailedError
          ? err.reason
          : err instanceof ConfigError
            ? 'config_error'
            : 'internal_error';
      log.warn({ ...line('onboarding.failed'), reason }, 'onboarding tour failed');
      throw err;
    }
  }

  private async readIndex(repoId: string): Promise<IndexInputs> {
    const { repoIntel } = this.deps;
    // Read first: a re-index during the generation must show as "index changed".
    const state = await repoIntel.getIndexState(repoId);
    const rankedPaths = await repoIntel.getTopFilesByRank(
      repoId,
      ONBOARDING_LIMITS.RANKED_PATHS_CONTEXT,
    );
    if (rankedPaths.length === 0) throw notIndexed();
    const [ranks, chains, map] = await Promise.all([
      repoIntel.getFileRank(repoId, rankedPaths),
      repoIntel.getCriticalPaths(repoId),
      repoIntel.getRepoMap(repoId),
    ]);
    const unknownCount = state.reason === 'no_data' || state.updatedAt.getTime() === 0;
    return {
      indexedSha: state.lastIndexedSha || null,
      filesIndexed: unknownCount ? null : state.filesIndexed,
      rankedPaths,
      readingPath: orderReadingPath(rankedPaths, ranks),
      criticalFiles: flattenCriticalFiles(chains),
      repoMap: map.text,
    };
  }

  /** Only the README and allowlisted root manifests are ever opened (never `.env*`). */
  private async readInputs(clone: string, index: IndexInputs): Promise<BoundedInputs> {
    const { files } = this.deps;
    const readmeName = (await files.rootNames(clone)).find((name) =>
      README_NAMES.includes(name.toLowerCase()),
    );
    const readme = readmeName
      ? await files.readHead(clone, readmeName, ONBOARDING_LIMITS.README_MAX_CHARS)
      : null;

    const manifests: ManifestText[] = [];
    for (const name of ONBOARDING_LIMITS.MANIFEST_ALLOWLIST) {
      if (manifests.length === ONBOARDING_LIMITS.MAX_MANIFESTS) break;
      if ((await files.pathKind(clone, name)) !== 'file') continue;
      const text = await files.readHead(clone, name, ONBOARDING_LIMITS.MANIFEST_MAX_CHARS);
      if (text !== null) manifests.push({ name, text });
    }

    return boundInputs({
      readme,
      manifests,
      repoMap: index.repoMap,
      rankedPaths: index.rankedPaths,
      readingPath: index.readingPath.map((f) => f.path),
      criticalFiles: index.criticalFiles,
    });
  }

  private async askModel(
    choice: FeatureModelChoice,
    repoFullName: string,
    bounded: BoundedInputs,
    outcome: Outcome,
    log: OnboardingLog,
  ): Promise<OnboardingNarrative> {
    const prompt = await buildOnboardingMessages(bounded, repoFullName);
    const sessionId = `${repoFullName}:onboarding`;
    logPrompt(log, {
      feature: 'onboarding',
      provider: choice.provider,
      model: choice.model,
      sessionId,
      sections: prompt.sections.map((s) =>
        sizeSection(s.name, s.source, s.text, s.wrapped, this.deps.countTokens),
      ),
    });

    const llm = await this.deps.llm(choice.provider); // ConfigError (no key) propagates
    try {
      const result = await withTimeout(
        llm.completeStructured({
          model: choice.model,
          schema: OnboardingNarrative,
          schemaName: NARRATIVE_SCHEMA_NAME,
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
          maxRetries: 0,
          maxTokens: ONBOARDING_LIMITS.OUTPUT_MAX_TOKENS,
          // The default model reasons by default and would leave no room for the answer.
          reasoning: 'off',
          timeoutMs: this.llmTimeoutMs,
          sessionId,
        }),
        this.llmTimeoutMs,
      );
      outcome.tokensIn = result.tokensIn;
      outcome.tokensOut = result.tokensOut;
      outcome.costUsd = result.costUsd;
      return result.data;
    } catch (err) {
      throw new GenerationFailedError(classifyLlmFailure(err));
    }
  }

  /** The files and their order come from the index; the model only adds text. */
  private async buildTour(
    repoId: string,
    clone: string,
    choice: FeatureModelChoice,
    index: IndexInputs,
    bounded: BoundedInputs,
    narrative: OnboardingNarrative,
    outcome: Outcome,
  ): Promise<OnboardingTour> {
    const critical = attachNotes(index.criticalFiles, narrative.critical_notes);
    const reading = attachNotes(
      index.readingPath.map((f) => f.path),
      narrative.reading_why.map((r) => ({ path: r.path, note: r.why })),
    );
    const manifestText = (name: string) => bounded.manifests.find((m) => m.name === name)?.text ?? '';
    const steps = groundSteps(narrative.run_steps, {
      sentTexts: [bounded.readme ?? '', ...bounded.manifests.map((m) => m.text)],
      scripts: extractDeclaredScripts(manifestText('package.json')),
      targets: extractMakeTargets(manifestText('Makefile')),
    });
    const tasks = await Promise.all(
      selectTasks(narrative.first_tasks).map(async (task, i) => {
        const exists =
          task.scope !== null && (await this.deps.files.pathKind(clone, task.scope)) !== null;
        const scope = exists ? task.scope : null;
        if (scope === null && narrative.first_tasks[i]!.scope !== null) outcome.droppedScopes += 1;
        return { ...task, scope };
      }),
    );
    outcome.droppedNotes = critical.dropped + reading.dropped;
    outcome.droppedSteps = steps.dropped;

    const tour = OnboardingTour.safeParse({
      repo_id: repoId,
      generated_at: this.now().toISOString(),
      files_indexed: index.filesIndexed,
      provider: choice.provider,
      model: choice.model,
      indexed_sha: index.indexedSha,
      architecture_overview: {
        body: clampProse(narrative.architecture.body, ONBOARDING_LIMITS.ARCH_BODY_MAX_CHARS),
        diagram: clampDiagram(narrative.architecture.diagram),
      },
      critical_paths: { files: critical.items },
      how_to_run: { steps: steps.steps },
      guided_reading: {
        files: index.readingPath.map((f, i) => ({ ...f, why: reading.items[i]!.note })),
      },
      first_tasks: { tasks },
    });
    // A bug here, not bad input: a ZodError would surface as a 422 with details.
    if (!tour.success) throw new AppError('internal_error', 'Internal error', 500);
    return tour.data;
  }
}
