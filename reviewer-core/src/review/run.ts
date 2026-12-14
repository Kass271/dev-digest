import type {
  Finding,
  LLMProvider,
  PromptAssembly,
  Review,
  RunEventKind,
  UnifiedDiff,
} from '@devdigest/shared';
import { Review as ReviewSchema } from '@devdigest/shared';
import {
  assemblePrompt,
  describePrompt,
  type ProjectDocInput,
  type PromptIntent,
  type PromptSectionInfo,
  type ResolvedProjectDocs,
  type SkillInput,
} from '../prompt.js';
import { groundFindings, groundingSummary } from '../grounding.js';
import { charsPerFile, reduceReviews, scoreFromFindings, sliceDiff } from './reduce.js';

/**
 * reviewPullRequest — the review engine entry point.
 *
 * given (diff + resolved agent inputs + injected LLM) → grounded Review.
 *
 * This is the pure core lifted out of the server's `ReviewService.runOneAgent`:
 * assemble prompt → single-pass OR map-reduce per file → reduce → SHARED
 * citation-grounding gate. It performs NO I/O beyond the injected LLM provider
 * (no DB, GitHub, fs, memory retrieval, intent, or persistence) — those stay in
 * the caller (server persists + streams SSE; runner posts + writes an artifact).
 *
 * Skill bodies / memory / specs are RESOLVED strings here: the caller turns
 * AgentManifest skill slugs into bodies (DB in the studio, fs in the runner).
 */

/** Default map-reduce threshold (matches the server's FILE_MAP_THRESHOLD_LINES). */
export const DEFAULT_MAP_THRESHOLD_LINES = 400;
/** Default structured-output reprompt retries (matches REVIEW_MAX_RETRIES). */
export const DEFAULT_REVIEW_MAX_RETRIES = 2;

export type ReviewStrategy = 'auto' | 'single-pass' | 'map-reduce';
export type ReviewMode = 'single-pass' | 'map-reduce';

/** Progress event emitted during a review (server → SSE bus, runner → log). */
export interface ReviewEvent {
  kind: RunEventKind;
  msg: string;
  data?: unknown;
}

/** One prompt-log record: which call (mode/chunk) and its content-free sections. */
export interface PromptLogRecord {
  model: string;
  mode: ReviewMode;
  chunk: string;
  sections: PromptSectionInfo[];
}

export interface ReviewInput {
  /** Agent system prompt (trusted). */
  systemPrompt: string;
  /** Model id understood by the injected provider (e.g. 'deepseek/deepseek-v4-flash'). */
  model: string;
  /** The PR's unified diff (already parsed; hunks carry new-side line numbers). */
  diff: UnifiedDiff;
  /** Injected LLM provider (OpenRouter in CI, OpenAI/Anthropic in the studio). */
  llm: LLMProvider;
  /** 'auto' (default) picks single-pass unless the diff is large + multi-file. */
  strategy?: ReviewStrategy;
  /**
   * Resolved skills (NOT slugs) — `{ name, version, body }`, or bare bodies
   * (CI runner). Wrapped, escaped and budgeted inside the engine.
   */
  skills?: Array<SkillInput | string>;
  /** Override the per-call skills budget (chars). */
  skillsBudgetChars?: number;
  /** Curated memory items. */
  memory?: string[];
  /**
   * Project context (untrusted; delimiter-wrapped downstream). Documents
   * `{ path, text }` are budgeted whole; bare strings are passed through.
   */
  specs?: Array<ProjectDocInput | string>;
  /** Override the per-call documents budget (chars). */
  projectContextBudgetChars?: number;
  /**
   * Optional callers-of-changed-symbols digest (T1.3). Untrusted; rendered
   * before the diff section. Empty/undefined → section omitted.
   */
  callers?: string;
  /**
   * Optional repo skeleton / map (T3). Untrusted; rendered before the project
   * context section. Empty/undefined → section omitted.
   */
  repoMap?: string;
  /** PR author's description/body (untrusted; truncated + delimiter-wrapped in
      the prompt). Empty/undefined → section omitted. */
  prDescription?: string;
  /**
   * Derived PR intent (untrusted hint; see `PromptIntent`). Adds a `## PR intent`
   * section + scope rules. It NEVER affects grounding, score or verdict. Absent →
   * the prompt is unchanged and every finding's `outside_intent` is nulled.
   */
  intent?: PromptIntent;
  /** Task framing line, e.g. "Review PR #482 …". */
  task?: string;
  /** Override the structured-output retry budget. */
  maxRetries?: number;
  /** Override the map-reduce line threshold. */
  mapThresholdLines?: number;
  /**
   * OpenRouter session id — forwarded on every LLM call so all chunks of this
   * review group into one session in the OpenRouter dashboard.
   */
  sessionId?: string;
  /**
   * Prompt logging. When set with `onPrompt`, it is called once per LLM call
   * with section metadata only (never text) — a typed side channel, NOT a
   * progress event. The core reads no env: the caller decides `verbose`
   * (adds hashes/previews/diff stats — dev only).
   */
  promptLog?: {
    countTokens?: (text: string) => number;
    verbose?: boolean;
    onPrompt?: (rec: PromptLogRecord) => void;
  };
  /** Progress sink. */
  onEvent?: (e: ReviewEvent) => void;
  /**
   * Cancellation checkpoint, called before each (expensive) chunk LLM call.
   * Supply a function that THROWS to abort mid-run (the caller owns the error
   * type, e.g. the server's RunCancelledError); the engine stays agnostic.
   */
  checkCancelled?: () => void;
}

export interface ReviewOutcome {
  /** The reduced, GROUNDED review (findings that survived the citation gate). */
  review: Review;
  /** Human-readable grounding summary, e.g. "3/4 passed". */
  grounding: string;
  /** Findings dropped by grounding, with reasons (for logs / "never go silent"). */
  dropped: { finding: Finding; reason: string }[];
  /** Which path ran. */
  mode: ReviewMode;
  /** Prompt assembly (for the run trace). Single-pass: the one call; map-reduce: the whole-diff assembly. */
  assembly: PromptAssembly;
  /** Per-chunk labels (for the run trace's tool_calls). */
  chunks: { label: string }[];
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  /** Joined raw model outputs (for the run trace). */
  raw: string;
  /** Skills that made it into the prompt (after the budget) and those skipped. */
  skillsIncluded: SkillInput[];
  skillsSkipped: string[];
  /** Project documents that made it into the prompt and those skipped. */
  projectContext: {
    included: { path: string; chars: number }[];
    skipped: ResolvedProjectDocs['skipped'];
  };
}

function selectMode(strategy: ReviewStrategy, diff: UnifiedDiff, threshold: number): ReviewMode {
  if (strategy === 'single-pass') return 'single-pass';
  if (strategy === 'map-reduce') return diff.files.length > 1 ? 'map-reduce' : 'single-pass';
  // auto: map-reduce only when the diff is both large AND multi-file (else 1 call).
  const totalLines = diff.files.reduce((n, f) => n + f.additions + f.deletions, 0);
  return totalLines > threshold && diff.files.length > 1 ? 'map-reduce' : 'single-pass';
}

export async function reviewPullRequest(input: ReviewInput): Promise<ReviewOutcome> {
  const threshold = input.mapThresholdLines ?? DEFAULT_MAP_THRESHOLD_LINES;
  const maxRetries = input.maxRetries ?? DEFAULT_REVIEW_MAX_RETRIES;
  const mode = selectMode(input.strategy ?? 'auto', input.diff, threshold);
  const emit = (kind: RunEventKind, msg: string, data?: unknown) =>
    input.onEvent?.({ kind, msg, data });

  const promptParts = {
    system: input.systemPrompt,
    skills: input.skills,
    ...(input.skillsBudgetChars !== undefined ? { skillsBudgetChars: input.skillsBudgetChars } : {}),
    memory: input.memory,
    specs: input.specs,
    ...(input.projectContextBudgetChars !== undefined
      ? { projectContextBudgetChars: input.projectContextBudgetChars }
      : {}),
    callers: input.callers,
    repoMap: input.repoMap,
    prDescription: input.prDescription,
    intent: input.intent,
    task: input.task,
  };

  // Whole-diff assembly is the trace default; overwritten below for single-pass.
  const whole = assemblePrompt({ ...promptParts, diff: input.diff.raw });
  let assembly: PromptAssembly = whole.assembly;
  const skillsIncluded = whole.skills.included;
  const skillsSkipped = whole.skills.skipped;

  const chunks =
    mode === 'map-reduce'
      ? input.diff.files.map((f) => ({ label: f.path, diffText: sliceDiff(input.diff, f.path) }))
      : [{ label: 'all files', diffText: input.diff.raw }];

  if (skillsIncluded.length > 0 || skillsSkipped.length > 0) {
    const chars = whole.assembly.skills?.length ?? 0;
    const tokens = Math.round(chars / 4);
    const calls = chunks.length;
    emit(
      'info',
      `Loaded ${skillsIncluded.length} skill(s) (~${tokens.toLocaleString('en-US')} tokens` +
        (calls > 1 ? ` × ${calls} calls` : '') +
        `): ${skillsIncluded.map((s) => s.name).join(', ')}`,
      {
        event: 'skills.loaded',
        skills: skillsIncluded.map((s) => ({ name: s.name, version: s.version ?? null })),
        tokens,
        calls,
      },
    );
  }
  if (skillsSkipped.length > 0) {
    emit('info', `Skills budget exceeded — skipped: ${skillsSkipped.join(', ')}`, {
      event: 'skills.budget_exceeded',
      skipped: skillsSkipped,
    });
  }

  if (whole.assembly.intent) {
    emit('info', `PR intent attached (confidence: ${input.intent?.confidence_level})`, {
      event: 'intent.attached',
      level: input.intent?.confidence_level,
      chars: whole.assembly.intent.length,
    });
  }

  emit(
    'info',
    mode === 'map-reduce'
      ? `Large diff → map-reduce over ${input.diff.files.length} files`
      : `Reviewing ${input.diff.files.length} changed file(s) in one pass`,
  );

  const partials: Review[] = [];
  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd: number | null = 0;
  const raws: string[] = [];

  // Per-file char counts for verbose prompt logs, computed once (one pass over the raw diff).
  let diffChars: Map<string, number> | undefined;
  for (const chunk of chunks) {
    // Cancellation checkpoint — stop before the next (expensive) LLM call.
    input.checkCancelled?.();
    // 'map:' prefix only for the map-reduce path (one call per file). In
    // single-pass there is exactly one chunk (the whole diff) — don't mislabel it.
    emit(
      'tool',
      mode === 'map-reduce' ? `map: reviewing ${chunk.label}` : `Reviewing ${chunk.label} in one pass`,
      { file: chunk.label },
    );
    const a = assemblePrompt({ ...promptParts, diff: chunk.diffText });
    if (mode === 'single-pass') assembly = a.assembly;
    if (input.promptLog?.onPrompt) {
      // Logging is a side channel: a failing logger or tokenizer must never fail the review.
      try {
        const chunkFiles =
          mode === 'map-reduce' ? input.diff.files.filter((f) => f.path === chunk.label) : input.diff.files;
        const sections = describePrompt({ ...promptParts, diff: chunk.diffText }, a, {
          ...(input.promptLog.countTokens ? { countTokens: input.promptLog.countTokens } : {}),
          ...(input.promptLog.verbose ? { verbose: true } : {}),
          diffFileCount: chunkFiles.length,
          diffFiles: (input.promptLog.verbose ? chunkFiles : []).map((f) => ({
            path: f.path,
            additions: f.additions,
            deletions: f.deletions,
            chars: mode === 'map-reduce' ? chunk.diffText.length : (diffChars ??= charsPerFile(input.diff)).get(f.path) ?? 0,
          })),
        });
        input.promptLog.onPrompt({ model: input.model, mode, chunk: chunk.label, sections });
      } catch {
        emit('info', 'Prompt log unavailable for this call');
      }
    }
    const res = await input.llm.completeStructured<Review>({
      model: input.model,
      schema: ReviewSchema,
      schemaName: 'Review',
      messages: a.messages,
      maxRetries,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    });
    tokensIn += res.tokensIn;
    tokensOut += res.tokensOut;
    costUsd = costUsd == null || res.costUsd == null ? null : costUsd + res.costUsd;
    raws.push(res.raw);
    partials.push(res.data);
    emit('result', `${chunk.label}: ${res.data.findings.length} candidate finding(s)`);
  }

  const merged = reduceReviews(partials);
  emit(
    'result',
    `Reduced to ${merged.findings.length} finding(s); verdict=${merged.verdict}, score=${merged.score}`,
  );

  // SHARED citation-grounding gate (the only post-step; not duplicated per strategy).
  const ground = groundFindings(merged.findings, input.diff);
  const grounding = groundingSummary(ground);
  for (const d of ground.dropped) {
    emit('info', `grounding dropped "${d.finding.title}": ${d.reason}`);
  }
  emit('result', `Citation grounding: ${grounding}`);

  // Score is derived from the findings that SURVIVED grounding (not the model's
  // self-reported number, and not the pre-grounding set) so the score, the
  // findings list, and the deterministic event always agree.
  // `outside_intent` is a label only. Without an intent the model had nothing to
  // compare against, so any label it invented is discarded (null). Severity, score
  // and verdict are untouched either way.
  const kept = whole.assembly.intent
    ? ground.kept
    : ground.kept.map((f) => ({ ...f, outside_intent: null }));
  return {
    review: { ...merged, findings: kept, score: scoreFromFindings(kept) },
    grounding,
    dropped: ground.dropped,
    mode,
    assembly,
    chunks: chunks.map((c) => ({ label: c.label })),
    tokensIn,
    tokensOut,
    costUsd,
    raw: raws.join('\n---\n'),
    skillsIncluded,
    skillsSkipped,
    projectContext: {
      included: whole.projectDocs.included.map(({ path, chars }) => ({ path, chars })),
      skipped: whole.projectDocs.skipped,
    },
  };
}
