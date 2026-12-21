/* TrendChart — recall / precision / citation per completed full run.
   Fixed-size recharts LineChart; one <Line> per metric and dataset segment so
   lines break where the case set changes. Points are keyboard-focusable and
   show an accessible tooltip. Props only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import type { EvalTrendPoint } from "@devdigest/shared";
import { formatPercent, formatUsd2, shortDataset, DASH } from "../helpers";

type Metric = "recall" | "precision" | "citation_accuracy";
const METRICS: { key: Metric; label: "recall" | "precision" | "citation"; color: string }[] = [
  { key: "recall", label: "recall", color: "#6366f1" },
  { key: "precision", label: "precision", color: "#f59e0b" },
  { key: "citation_accuracy", label: "citation", color: "#10b981" },
];

interface DotProps {
  cx?: number;
  cy?: number;
  index?: number;
  value?: number | null;
}

export function TrendChart({
  points,
  width = 640,
  height = 240,
}: {
  points: EvalTrendPoint[];
  width?: number;
  height?: number;
}) {
  const t = useTranslations("evalUi");
  const [active, setActive] = React.useState<number | null>(null);

  const sorted = React.useMemo(
    () => [...points].sort((a, b) => Date.parse(a.ran_at) - Date.parse(b.ran_at)),
    [points],
  );

  // Segment index per point: increments whenever the dataset version changes.
  const { segOf, segments, datasets } = React.useMemo(() => {
    const segOf: number[] = [];
    let seg = -1;
    let prev: string | null = null;
    for (const p of sorted) {
      if (p.dataset_version !== prev) seg++;
      prev = p.dataset_version;
      segOf.push(seg);
    }
    return { segOf, segments: seg + 1, datasets: new Set(sorted.map((p) => p.dataset_version)) };
  }, [sorted]);

  const rows = sorted.map((p, i) => {
    const row: Record<string, number | null> = { i };
    for (const m of METRICS) row[`${m.key}_${segOf[i]}`] = p[m.key];
    return row;
  });

  const pct = (v: number | null) => formatPercent(v) ?? DASH;
  const tooltipFor = (i: number) => {
    const p = sorted[i]!;
    const head = [
      `v${p.agent_version}`,
      p.model,
      shortDataset(p.dataset_version),
      formatUsd2(p.cost_usd) ?? DASH,
      t("trialCount", { count: p.trials }),
    ].join(" · ");
    const values = t("trend.tooltipValues", {
      recall: pct(p.recall),
      precision: pct(p.precision),
      citation: pct(p.citation_accuracy),
    });
    return { head, values };
  };

  if (sorted.length === 0) {
    return (
      <div>
        <div style={{ fontSize: 11, letterSpacing: "0.06em", color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
          {t("trend.title")}
        </div>
        <div style={{ color: "var(--text-muted)", fontSize: 13, padding: 16 }}>{t("trend.empty")}</div>
      </div>
    );
  }

  const last = sorted[sorted.length - 1]!;
  const first = sorted[0]!;
  const shown = active != null ? tooltipFor(active) : null;

  return (
    <div>
      <div style={{ fontSize: 11, letterSpacing: "0.06em", color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
        {t("trend.title")}
      </div>

      <p style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", margin: -1 }}>
        {t("trend.summary", {
          count: sorted.length,
          first: first.agent_version,
          last: last.agent_version,
          recall: pct(last.recall),
          precision: pct(last.precision),
          citation: pct(last.citation_accuracy),
        })}
      </p>

      {datasets.size > 1 && (
        <div role="note" style={{ fontSize: 12.5, color: "var(--text-secondary)", marginBottom: 8 }}>
          {t("trend.mixedSets", { count: datasets.size })}
        </div>
      )}

      <ul aria-label={t("trend.legend")} style={{ display: "flex", gap: 14, listStyle: "none", margin: "0 0 6px", padding: 0, fontSize: 12 }}>
        {METRICS.map((m) => (
          <li key={m.key} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: m.color }} />
            {t(`metrics.${m.label}`)}
          </li>
        ))}
      </ul>

      <div role="group" aria-label={t("trend.chartLabel")} style={{ width, maxWidth: "100%" }}>
        <LineChart width={width} height={height} data={rows} margin={{ top: 10, right: 14, bottom: 6, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="i" hide />
          <YAxis
            domain={[0, 1]}
            tick={{ fontSize: 12, fill: "var(--text-muted)" }}
            tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
            axisLine={false}
            tickLine={false}
            width={42}
          />
          {METRICS.flatMap((m) =>
            Array.from({ length: segments }, (_, s) => (
              <Line
                key={`${m.key}_${s}`}
                dataKey={`${m.key}_${s}`}
                type="monotone"
                stroke={m.color}
                strokeWidth={2}
                connectNulls={false}
                isAnimationActive={false}
                activeDot={false}
                dot={(props: DotProps & { key?: React.Key }) => {
                  const { cx, cy, index, value, key } = props;
                  if (cx == null || cy == null || index == null || value == null) return <g key={key} />;
                  const p = sorted[index]!;
                  return (
                    <circle
                      key={key}
                      cx={cx}
                      cy={cy}
                      r={active === index ? 6 : 4}
                      fill={m.color}
                      tabIndex={0}
                      role="img"
                      aria-label={`${t("trend.point", { metric: t(`metrics.${m.label}`), value: pct(value), version: p.agent_version })} · ${tooltipFor(index).head}`}
                      onFocus={() => setActive(index)}
                      onBlur={() => setActive(null)}
                      onMouseEnter={() => setActive(index)}
                      onMouseLeave={() => setActive(null)}
                      style={{ outline: "none", cursor: "pointer" }}
                    />
                  );
                }}
              />
            )),
          )}
        </LineChart>
      </div>

      <div role="status" aria-live="polite" style={{ minHeight: 36, fontSize: 12.5, marginTop: 6 }}>
        {shown && (
          <>
            <div style={{ fontWeight: 600 }}>{shown.head}</div>
            <div className="tnum" style={{ color: "var(--text-secondary)" }}>{shown.values}</div>
          </>
        )}
      </div>
    </div>
  );
}
