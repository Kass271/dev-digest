/* Pure helpers for the Evals tab. */
import type { EvalCaseListItem, EvalRunSummary } from "@devdigest/shared";

export type ChipInfo = { kind: "empty" } | { kind: "label"; text: string };

/** Right-hand chip of a case row: "empty []", "CRITICAL · security" or kind · file. */
export function caseChip(c: Pick<EvalCaseListItem, "expected_output">): ChipInfo {
  const first = c.expected_output[0];
  if (!first) return { kind: "empty" };
  if (first.severity && first.category) return { kind: "label", text: `${first.severity.toUpperCase()} · ${first.category}` };
  if (first.severity) return { kind: "label", text: first.severity.toUpperCase() };
  if (first.category) return { kind: "label", text: first.category };
  return { kind: "label", text: `${first.kind} · ${first.file}` };
}

export function expectedFindings(c: Pick<EvalCaseListItem, "expected_output">): number {
  return c.expected_output.filter((e) => e.kind === "must_find").length;
}

export function passedCount(cases: Pick<EvalCaseListItem, "status">[]): number {
  return cases.filter((c) => c.status === "passed").length;
}

/** The run to show progress for: the polled/started one, else one still running in the list. */
export function pickRunning(
  polled: EvalRunSummary | undefined,
  recent: EvalRunSummary[] | undefined,
): EvalRunSummary | null {
  if (polled?.status === "running") return polled;
  return recent?.find((r) => r.status === "running") ?? null;
}
