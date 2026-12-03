import type { LogLine } from "@devdigest/ui";
import type { RunTrace } from "@devdigest/shared";

interface RawEvent {
  t: string;
  kind: string;
  msg: string;
}

/** Map run-bus events to the LiveLogStream LogLine shape. */
export function eventsToLog(events: RawEvent[]): LogLine[] {
  return events.map((e) => ({ t: e.t, k: e.kind as LogLine["k"], m: e.msg }));
}

/** Map a persisted trace's log to the LiveLogStream LogLine shape. */
export function traceLog(trace: RunTrace | undefined): LogLine[] {
  return trace?.log.map((l) => ({ t: l.t, k: l.kind as LogLine["k"], m: l.msg })) ?? [];
}

/** Seconds-formatted duration. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Token in→out summary (e.g. "12k→1.5k"). */
export function formatTokens(tokensIn: number, tokensOut: number): string {
  return `${(tokensIn / 1000).toFixed(0)}k→${(tokensOut / 1000).toFixed(1)}k`;
}

/** Prompt tokens contributed by the run's skills: the sum of the per-skill
 *  `tokens` that were reported, and its share of `tokens_in` (1 dp). Null when
 *  no skill carries a token count (older traces). `pct` is null when the input
 *  token count is unknown/zero. */
export function skillTokensSummary(
  skills: RunTrace["skills_used"],
  tokensIn: number,
): { total: number; pct: number | null } | null {
  const counted = (skills ?? []).filter((sk) => typeof sk.tokens === "number");
  if (counted.length === 0) return null;
  const total = counted.reduce((sum, sk) => sum + (sk.tokens ?? 0), 0);
  const pct = tokensIn > 0 ? Math.round((total / tokensIn) * 1000) / 10 : null;
  return { total, pct };
}
