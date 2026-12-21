/* RecentRunsTable — run history with a checkbox per run. Exactly two selected
   enables Compare and disables the other checkboxes. Controlled, props only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRunSummary } from "@devdigest/shared";
import { Button } from "@devdigest/ui";
import { formatCost } from "@/components/cost-badge";
import { NullValue } from "../NullValue";
import { formatDateTime, formatPercent } from "../helpers";

const th: React.CSSProperties = { textAlign: "left", padding: "8px 10px", fontSize: 11, color: "var(--text-muted)", fontWeight: 600 };
const td: React.CSSProperties = { padding: "8px 10px", fontSize: 13, borderTop: "1px solid var(--border)" };

export function RecentRunsTable({
  runs,
  selectedIds,
  onSelectedIdsChange,
  onCompare,
  timeZone,
}: {
  runs: EvalRunSummary[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  /** Called with the two selected run ids when Compare is pressed. */
  onCompare: (ids: [string, string]) => void;
  timeZone?: "UTC";
}) {
  const t = useTranslations("evalUi");
  const full = selectedIds.length >= 2;

  const toggle = (id: string, on: boolean) =>
    onSelectedIdsChange(on ? [...selectedIds.filter((x) => x !== id), id] : selectedIds.filter((x) => x !== id));

  if (runs.length === 0) {
    return <div style={{ color: "var(--text-muted)", fontSize: 13, padding: 16 }}>{t("table.empty")}</div>;
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
        <Button
          kind="secondary"
          size="sm"
          disabled={selectedIds.length !== 2}
          onClick={() => selectedIds.length === 2 && onCompare([selectedIds[0]!, selectedIds[1]!])}
        >
          {t("table.compare")}
        </Button>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("table.selectedHint", { count: selectedIds.length })}</span>
      </div>
      <table aria-label={t("table.ariaLabel")} style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={th} />
            {(["ranAt", "version", "recall", "precision", "citation", "invalid", "pass", "cost", "status"] as const).map((k) => (
              <th key={k} style={th} scope="col">
                {t(`table.${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const checked = selectedIds.includes(r.id);
            const when = formatDateTime(r.started_at, timeZone);
            const cost = formatCost(r.cost_usd);
            const pct = (v: number | null) => formatPercent(v) ?? <NullValue reason={t("null.notMeasured")} />;
            return (
              <tr key={r.id}>
                <td style={td}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={full && !checked}
                    aria-label={t("table.select", { version: r.agent_version, dateTime: when })}
                    onChange={(e) => toggle(r.id, e.target.checked)}
                  />
                </td>
                <td style={td} className="tnum">{when}</td>
                <td style={td}>v{r.agent_version}</td>
                <td style={td} className="tnum">{pct(r.recall)}</td>
                <td style={td} className="tnum">{pct(r.precision)}</td>
                <td style={td} className="tnum">{pct(r.citation_accuracy)}</td>
                <td style={td} className="tnum">{r.invalid_citations ?? <NullValue reason={t("null.notMeasured")} />}</td>
                <td style={td} className="tnum">
                  {r.cases_passed == null ? <NullValue reason={t("null.notMeasured")} /> : `${r.cases_passed}/${r.cases_total}`}
                </td>
                <td style={td} className="tnum">{cost ?? <NullValue reason={t("null.costUnknown")} />}</td>
                <td style={td}>
                  {r.status === "completed" ? "✓ " : r.status === "failed" ? "✕ " : "… "}
                  {r.status === "running"
                    ? t("status.running", { done: r.cases_done, total: r.cases_total })
                    : t(`status.${r.status}`)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
