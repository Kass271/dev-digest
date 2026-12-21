/* MetricCards — Recall / Precision / Citation of the latest run with the
   change vs the previous run (hidden when null) and a sparkline. Props only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalDashboard, EvalRunSummary } from "@devdigest/shared";
import { Sparkline } from "../Sparkline";
import { NullValue } from "../NullValue";
import { formatFractionDelta, formatPercent } from "../helpers";

export type MetricKey = "recall" | "precision" | "citation_accuracy";
const CARDS: { key: MetricKey; label: "recall" | "precision" | "citation"; color: string }[] = [
  { key: "recall", label: "recall", color: "#6366f1" },
  { key: "precision", label: "precision", color: "#f59e0b" },
  { key: "citation_accuracy", label: "citation", color: "#10b981" },
];

export function MetricCards({
  current,
  delta,
  sparklines,
}: {
  current: EvalRunSummary | null;
  /** Previous-run change per metric (fraction); null hides the delta. */
  delta: EvalDashboard["delta"];
  sparklines?: Partial<Record<MetricKey, (number | null)[]>>;
}) {
  const t = useTranslations("evalUi");
  return (
    <div
      role="group"
      aria-label={t("cards.ariaLabel")}
      style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 14 }}
    >
      {CARDS.map(({ key, label, color }) => {
        const value = formatPercent(current?.[key]);
        const d = formatFractionDelta(delta[key]);
        const spark = sparklines?.[key];
        return (
          <div
            key={key}
            data-testid={`metric-card-${key}`}
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ fontSize: 11, letterSpacing: "0.06em", color: "var(--text-muted)", fontWeight: 600 }}>
              {t(`metrics.${label}`).toUpperCase()}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span className="tnum" style={{ fontSize: 26, fontWeight: 700 }}>
                {value ?? <NullValue reason={t(current ? "null.notMeasured" : "null.noRuns")} />}
              </span>
              {d && (
                <span
                  className="tnum"
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: d.startsWith("▲") ? "var(--ok, #10b981)" : d.startsWith("▼") ? "var(--crit)" : "var(--text-muted)",
                  }}
                >
                  {d}
                </span>
              )}
            </div>
            {key === "citation_accuracy" && current && current.invalid_citations != null && (
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {t("invalidCitationCount", { count: current.invalid_citations })}
              </div>
            )}
            {spark && spark.length > 0 && (
              <Sparkline values={spark} color={color} label={t("cards.sparklineLabel", { metric: t(`metrics.${label}`) })} />
            )}
          </div>
        );
      })}
    </div>
  );
}
