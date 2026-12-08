import type { BlastResponse, DownstreamImpact } from '@devdigest/shared';
import type { BlastResult } from '../repo-intel/types.js';

/** Pure, deterministic blast-radius shaping: no I/O, no LLM. */

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sortedUnique = (xs: Iterable<string>) => [...new Set(xs)].sort(byString);

/** "1 caller" / "3 callers". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Group the facade's flat caller rows under the changed symbol they reach.
 * One entry per distinct changed symbol NAME (callers carry only `viaSymbol`),
 * in `changedSymbols` order; a symbol with no callers keeps an empty list.
 * Endpoints/crons come from the caller files' facts (persistent path only).
 */
export function groupDownstream(result: BlastResult): DownstreamImpact[] {
  const names = [...new Set(result.changedSymbols.map((s) => s.name))];
  return names.map((symbol) => {
    const callers = result.callers
      .filter((c) => c.viaSymbol === symbol)
      .map((c) => ({ name: c.symbol, file: c.file, line: c.line }));
    const facts = [...new Set(callers.map((c) => c.file))].map((f) => result.factsByFile?.[f]);
    return {
      symbol,
      callers,
      endpoints_affected: sortedUnique(facts.flatMap((f) => f?.endpoints ?? [])),
      crons_affected: sortedUnique(facts.flatMap((f) => f?.crons ?? [])),
    };
  });
}

export interface BlastCounts {
  symbols: number;
  callers: number;
  callerFiles: number;
  endpoints: number;
  crons: number;
  degraded: boolean;
}

/** One-line summary built from the counts only (never from repo text, never an LLM). */
export function buildSummary(c: BlastCounts): string {
  const note = c.degraded ? ' Index incomplete: callers may be missing.' : '';
  if (c.symbols === 0) return `No changed symbols found.${note}`;
  const parts = [plural(c.symbols, 'changed symbol')];
  parts.push(
    c.callers === 0
      ? 'no callers outside their own files'
      : `${plural(c.callers, 'caller')} in ${plural(c.callerFiles, 'file')}`,
  );
  if (c.endpoints > 0) parts.push(plural(c.endpoints, 'endpoint'));
  if (c.crons > 0) parts.push(plural(c.crons, 'cron job'));
  return `${parts.join(', ')}.${note}`;
}

export function buildBlastResponse(result: BlastResult): BlastResponse {
  const downstream = groupDownstream(result);
  const callers = downstream.flatMap((d) => d.callers);
  const impacted_endpoints = sortedUnique([
    ...result.impactedEndpoints,
    ...downstream.flatMap((d) => d.endpoints_affected),
  ]);
  const degraded = result.degraded ?? false;
  return {
    changed_symbols: result.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
    downstream,
    impacted_endpoints,
    degraded,
    reason: degraded ? (result.reason ?? 'no_data') : null,
    summary: buildSummary({
      symbols: downstream.length,
      // distinct callers: one caller reaching two changed symbols counts once
      callers: new Set(callers.map((c) => `${c.file}|${c.name}`)).size,
      callerFiles: new Set(callers.map((c) => c.file)).size,
      endpoints: impacted_endpoints.length,
      crons: new Set(downstream.flatMap((d) => d.crons_affected)).size,
      degraded,
    }),
  };
}
