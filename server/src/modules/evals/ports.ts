import type {
  EvalCaseResult,
  EvalConfigSnapshot,
  EvalExpectation,
  EvalPrMeta,
  EvalReasonCode,
  EvalRunScope,
  EvalRunStatus,
} from '@devdigest/shared';
import type { LLMProvider } from '@devdigest/shared';

/**
 * Ports of the eval run executor (onion: the application service depends on these,
 * infrastructure is injected). No I/O types leak in.
 */

/** One case as frozen at run start; later edits or deletes never reach a running run. */
export interface EvalCaseSnapshot {
  id: string;
  name: string;
  input_diff: string;
  input_meta: EvalPrMeta | null;
  expected_output: EvalExpectation[];
}

export interface EvalRunSnapshot {
  workspaceId: string;
  agentId: string;
  agentName: string;
  scope: EvalRunScope;
  datasetVersion: string;
  config: EvalConfigSnapshot;
  /** Effective skill bodies, read once at run start; only name + version are stored in `config`. */
  skills: Array<{ name: string; version: number; body: string }>;
  cases: EvalCaseSnapshot[];
}

export interface NewEvalRun {
  workspaceId: string;
  agentId: string;
  scope: EvalRunScope;
  config: EvalConfigSnapshot;
  datasetVersion: string;
  casesTotal: number;
}

/** A finished case as stored: the public result plus the scoring counters and the frozen case. */
export interface EvalCaseRecord {
  caseId: string;
  caseName: string;
  snapshot: EvalCaseSnapshot;
  status: EvalCaseResult['status'];
  findings: EvalCaseResult['findings'];
  matchedMustFind: number;
  mustFindTotal: number;
  mustNotFlagHits: number;
  invalidCitations: number;
  costUsd: number | null;
  durationMs: number | null;
  /** Reason code only; never provider text. */
  error: EvalReasonCode | null;
}

export interface EvalRunFinish {
  status: Extract<EvalRunStatus, 'completed' | 'failed'>;
  casesPassed: number;
  casesErrored: number;
  trials: number;
  recall: number | null;
  precision: number | null;
  citationAccuracy: number | null;
  invalidCitations: number | null;
  costUsd: number | null;
  durationMs: number;
  error: EvalReasonCode | null;
}

export interface EvalRunStore {
  /** Inserts a `running` run; throws when the agent already has one (FR-023). */
  createRun(run: NewEvalRun): Promise<{ id: string; startedAt: Date }>;
  updateProgress(runId: string, casesDone: number): Promise<void>;
  saveCaseResult(runId: string, result: EvalCaseRecord): Promise<void>;
  finishRun(runId: string, finish: EvalRunFinish): Promise<void>;
}

/** Content-free logger: callers pass ids and numbers only. */
export interface EvalLogger {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
  error(obj: Record<string, unknown>, msg: string): void;
}

export interface EvalRunPorts {
  store: EvalRunStore;
  resolveLlm(provider: string): Promise<LLMProvider>;
  logger: EvalLogger;
  now(): number;
}

/** The agent already has a running run (partial unique index, FR-023). */
export class EvalRunInProgressError extends Error {
  constructor() {
    super('eval_run_in_progress');
  }
}

export interface EvalRunRow {
  id: string;
  workspaceId: string;
  agentId: string;
  scope: EvalRunScope;
  status: EvalRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  config: unknown;
  datasetVersion: string;
  casesTotal: number;
  casesDone: number;
  casesPassed: number;
  casesErrored: number;
  trials: number;
  recall: number | null;
  precision: number | null;
  citationAccuracy: number | null;
  invalidCitations: number | null;
  costUsd: number | null;
  durationMs: number | null;
  error: string | null;
}

export interface EvalCaseResultRow {
  id: string;
  runId: string;
  caseId: string;
  caseName: string;
  snapshot: unknown;
  status: EvalCaseResult['status'];
  findings: unknown;
  matchedMustFind: number;
  mustFindTotal: number;
  mustNotFlagHits: number;
  invalidCitations: number;
  costUsd: number | null;
  durationMs: number | null;
  error: string | null;
  finishedAt: Date;
}

export type EvalRunWithAgent = { run: EvalRunRow; agentName: string };

/** An eval case row as the run service reads it. */
export interface EvalCaseRow {
  id: string;
  name: string;
  inputDiff: string | null;
  inputMeta: unknown;
  expectedOutput: unknown;
}

export interface AgentRunConfig {
  id: string;
  name: string;
  provider: string;
  model: string;
  systemPrompt: string;
  strategy: string;
  version: number;
  enabled: boolean;
}

/** Read side of the eval runs (every query is scoped to the workspace). */
export interface EvalRunReadStore {
  agentConfig(workspaceId: string, agentId: string): Promise<AgentRunConfig | undefined>;
  /** Agents of the workspace in name order. */
  listAgents(workspaceId: string): Promise<AgentRunConfig[]>;
  /** The agent's cases, all of them or the ones in `ids`, in name order. */
  casesOf(workspaceId: string, agentId: string, ids?: string[]): Promise<EvalCaseRow[]>;
  /** Case count per agent (agents without cases are absent). */
  caseCounts(workspaceId: string): Promise<Map<string, number>>;
  /** Ids of cases that still exist among `ids` (for `case_deleted`). */
  existingCaseIds(workspaceId: string, ids: string[]): Promise<Set<string>>;
  getRun(workspaceId: string, runId: string): Promise<EvalRunWithAgent | undefined>;
  resultsOf(runId: string): Promise<EvalCaseResultRow[]>;
  fullRuns(
    workspaceId: string,
    o: { agentId?: string; since?: Date; status?: 'completed'; limit: number },
  ): Promise<EvalRunWithAgent[]>;
  /** Fails every `running` run (boot reaper); returns how many. */
  reapStale(): Promise<number>;
}
