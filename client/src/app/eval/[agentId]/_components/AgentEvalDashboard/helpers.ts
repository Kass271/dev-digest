/* Pure helpers for the agent eval dashboard. */
import { EVAL_LIMITS_MIRROR } from "@/lib/evals";
import type { EvalAlert } from "@devdigest/shared";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

/** `?days=` value: one of the allowed ranges, else the default. */
export function parseDays(raw: string | null | undefined): number {
  const n = Number(raw);
  return (EVAL_LIMITS_MIRROR.rangeDays as readonly number[]).includes(n) ? n : EVAL_LIMITS_MIRROR.rangeDaysDefault;
}

const joinAnd = (items: string[], t: Translate) =>
  items.length <= 1 ? (items[0] ?? "") : items.slice(1).reduce((a, b) => t("alert.join", { a, b }), items[0]!);

/**
 * The banner sentence for an alert, e.g. "Precision dipped 2 pts on v7 — recall and
 * citation both up". `t` is scoped to the `eval.dashboard` messages.
 */
export function alertSentence(alert: EvalAlert, t: Translate): string {
  if (alert.kind === "dataset_changed") {
    return t("alert.datasetChanged", { previous: alert.previous_version, version: alert.agent_version });
  }
  const dips = alert.metrics
    .filter((m) => m.delta < 0)
    .map((m) => t("alert.metricDip", { metric: m.metric, points: Math.max(1, Math.round(Math.abs(m.delta) * 100)) }));
  const ups = alert.metrics.filter((m) => m.delta > 0).map((m) => t("alert.metricName", { metric: m.metric }));
  return t("alert.regression", {
    dips: joinAnd(dips, t),
    version: alert.agent_version,
    ups: ups.length ? t("alert.ups", { names: joinAnd(ups, t), count: ups.length }) : "",
  });
}
