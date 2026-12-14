import type { PromptSectionInfo } from '@devdigest/reviewer-core';

/**
 * Structured, content-free logging for prompt construction (event
 * `prompt.assembled`). Records section names, sources and sizes only — never
 * prompt text, the diff, skills, specs, issue/doc bodies or file contents.
 * Pino only: never SSE, never the run trace.
 */

export type PromptFeature = 'review' | 'intent' | 'conventions' | 'onboarding' | 'risk_brief';

/** Minimal pino-compatible sink (a request logger or a RunLogger adapter). */
export interface PromptLogSink {
  info(obj: Record<string, unknown>, msg: string): void;
  debug?(obj: Record<string, unknown>, msg: string): void;
  /** pino child loggers expose their bindings (incl. the request id). */
  bindings?(): Record<string, unknown>;
}

export interface PromptLogInput {
  feature: PromptFeature;
  provider: string;
  model: string;
  /** Fastify request id (genReqId). Omitted when the sink already carries it. */
  correlationId?: string | undefined;
  runId?: string | undefined;
  sessionId: string;
  mode?: string | undefined;
  chunk?: string | undefined;
  sections: PromptSectionInfo[];
  /** Verbose records (hashes/previews/diff stats) go to `debug`, never `info`. */
  verbose?: boolean | undefined;
}

/** The request id of a pino child logger, when it has one. */
export function correlationIdOf(log: { bindings?(): Record<string, unknown> } | undefined): string | undefined {
  const id = log?.bindings?.().reqId;
  return typeof id === 'string' ? id : undefined;
}

export function buildPromptRecord(input: PromptLogInput): Record<string, unknown> {
  return {
    event: 'prompt.assembled',
    ...(input.correlationId !== undefined ? { correlationId: input.correlationId } : {}),
    ...(input.runId !== undefined ? { runId: input.runId } : {}),
    sessionId: input.sessionId,
    feature: input.feature,
    provider: input.provider,
    model: input.model,
    ...(input.mode !== undefined ? { mode: input.mode } : {}),
    ...(input.chunk !== undefined ? { chunk: input.chunk } : {}),
    totalChars: input.sections.reduce((n, s) => n + s.chars, 0),
    totalTokens: input.sections.reduce((n, s) => n + s.tokens, 0),
    sections: input.sections,
  };
}

export function logPrompt(log: PromptLogSink | undefined, input: PromptLogInput): void {
  if (!log) return;
  const rec = buildPromptRecord({ correlationId: correlationIdOf(log), ...stripUndefined(input) });
  if (input.verbose) log.debug?.(rec, 'prompt assembled');
  else log.info(rec, 'prompt assembled');
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
