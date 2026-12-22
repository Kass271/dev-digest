/* EvalOverviewView — /eval: one card per agent (latest run, sparkline,
   RECALL / PREC / CITE), recent runs across agents, "Run all agents". */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { EvalOverview, EvalRunAllResult, EvalRunSummary } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { Sparkline, NullValue, formatDateTime, formatPercent } from "@/components/eval";
import { useEvalOverview, useRunAllEvals } from "@/lib/hooks/evals";

const CARD: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 16,
  padding: "14px 18px",
  border: "1px solid var(--border)",
  borderRadius: 12,
  background: "var(--bg-surface)",
  color: "inherit",
  textDecoration: "none",
};

const BARS = [
  { key: "recall", color: "#3b82f6" },
  { key: "precision", color: "#10b981" },
  { key: "citation_accuracy", color: "#f59e0b" },
] as const;

export function EvalOverviewView() {
  const t = useTranslations("eval");
  const overview = useEvalOverview();
  const runAll = useRunAllEvals();
  const [result, setResult] = React.useState<EvalRunAllResult | null>(null);

  const crumb = [{ label: t("dashboard.crumbSkillsLab") }, { label: t("overview.title") }];
  const data = overview.data;

  return (
    <AppShell crumb={crumb}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 32px", display: "flex", flexDirection: "column", gap: 20 }}>
        <header style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: 24, fontWeight: 700 }}>{t("overview.title")}</h1>
            <p style={{ fontSize: 13.5, color: "var(--text-secondary)", marginTop: 4 }}>{t("overview.subtitle")}</p>
          </div>
          <Button
            kind="primary"
            icon="Play"
            loading={runAll.isPending}
            disabled={runAll.isPending}
            onClick={() => runAll.mutate(undefined, { onSuccess: setResult })}
          >
            {runAll.isPending ? t("overview.runAllBusy") : t("overview.runAll")}
          </Button>
        </header>

        {result && <RunAllNotice result={result} />}

        {overview.isLoading ? (
          <div role="status" aria-label={t("overview.loading")} style={{ display: "grid", gap: 10 }}>
            <Skeleton height={76} />
            <Skeleton height={76} />
          </div>
        ) : overview.isError || !data ? (
          <ErrorState title={t("overview.loadError")} onRetry={() => overview.refetch()} />
        ) : data.agents.length === 0 ? (
          <EmptyState icon="FlaskConical" title={t("overview.empty")} />
        ) : (
          <>
            <section aria-label={t("overview.agentsHeading")}>
              <h2 style={H2}>{t("overview.agentsHeading")}</h2>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                {data.agents.map((a) => (
                  <li key={a.agent_id}>
                    <AgentCard agent={a} />
                  </li>
                ))}
              </ul>
            </section>
            <RecentRuns runs={data.recent_runs} />
          </>
        )}
      </div>
    </AppShell>
  );
}

const H2: React.CSSProperties = { fontSize: 12, letterSpacing: 1, color: "var(--text-muted)", marginBottom: 10 };

function RunAllNotice({ result }: { result: EvalRunAllResult }) {
  const t = useTranslations("eval");
  return (
    <div role="status" style={{ fontSize: 13, padding: "10px 14px", border: "1px solid var(--border)", borderRadius: 8 }}>
      <div>{t("overview.runAllResult", { started: result.started.length, skipped: result.skipped.length })}</div>
      {result.skipped.length > 0 && (
        <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "var(--text-secondary)" }}>
          {result.skipped.map((s) => (
            <li key={s.agent_id}>{t("overview.skippedReason", { name: s.name, reason: s.reason })}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AgentCard({ agent }: { agent: EvalOverview["agents"][number] }) {
  const t = useTranslations("eval");
  const tUi = useTranslations("evalUi");
  const l = agent.latest;
  return (
    <Link href={`/eval/${agent.agent_id}`} aria-label={t("overview.openAgent", { name: agent.name })} style={CARD}>
      <Icon.Cpu size={20} style={{ color: "var(--accent)" }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{agent.name}</span>
          <span className="mono" style={{ fontSize: 11, padding: "2px 6px", borderRadius: 5, background: "var(--bg-hover)", color: "var(--text-muted)" }}>
            {agent.model}
          </span>
        </div>
        <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 3 }}>
          {l
            ? t("overview.lastRun", {
                version: l.agent_version,
                dateTime: formatDateTime(l.started_at),
                passed: l.cases_passed ?? 0,
                total: l.cases_total,
              })
            : t("overview.noRuns")}
        </div>
      </div>
      <Sparkline values={agent.sparkline} label={t("overview.sparkline", { name: agent.name })} />
      {(["recall", "precision", "citation"] as const).map((k, i) => {
        const v = formatPercent(l?.[BARS[i]!.key]);
        return (
          <div key={k} style={{ minWidth: 56, textAlign: "center" }}>
            <div style={{ fontSize: 10.5, letterSpacing: 1, color: "var(--text-muted)" }}>{t(`overview.${k}`)}</div>
            <div className="tnum" style={{ fontSize: 20, fontWeight: 700, color: BARS[i]!.color }}>
              {v ?? <NullValue reason={tUi(l ? "null.notMeasured" : "null.noRuns")} />}
            </div>
          </div>
        );
      })}
      <Icon.ChevronRight size={16} style={{ color: "var(--text-muted)" }} />
    </Link>
  );
}

function Bar({ value, color }: { value: number | null; color: string }) {
  const pct = formatPercent(value);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 130 }}>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: "var(--bg-hover)" }}>
        <div style={{ width: `${Math.max(0, Math.min(1, value ?? 0)) * 100}%`, height: "100%", borderRadius: 3, background: color }} />
      </div>
      <span className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", minWidth: 34, textAlign: "right" }}>
        {pct ?? "—"}
      </span>
    </div>
  );
}

function RecentRuns({ runs }: { runs: EvalRunSummary[] }) {
  const t = useTranslations("eval");
  const shown = runs.slice(0, 20);
  return (
    <section aria-label={t("overview.recentHeading")}>
      <h2 style={H2}>{t("overview.recentHeading")}</h2>
      {shown.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("overview.noRecent")}</p>
      ) : (
        <table aria-label={t("overview.table.ariaLabel")} style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--text-muted)", fontSize: 11 }}>
              {(["agent", "ranAt", "version", "recall", "precision", "citation", "pass", "status"] as const).map((k) => (
                <th key={k} scope="col" style={{ padding: "6px 10px", fontWeight: 600 }}>
                  {t(`overview.table.${k}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={{ padding: "8px 10px", fontWeight: 600 }}>{r.agent_name}</td>
                <td className="mono" style={{ padding: "8px 10px" }}>{formatDateTime(r.started_at)}</td>
                <td style={{ padding: "8px 10px", color: "var(--accent)" }}>v{r.agent_version}</td>
                <td style={{ padding: "8px 10px" }}><Bar value={r.recall} color={BARS[0].color} /></td>
                <td style={{ padding: "8px 10px" }}><Bar value={r.precision} color={BARS[1].color} /></td>
                <td style={{ padding: "8px 10px" }}><Bar value={r.citation_accuracy} color={BARS[2].color} /></td>
                <td style={{ padding: "8px 10px", fontWeight: 600 }}>{r.cases_passed != null ? `${r.cases_passed}/${r.cases_total}` : "—"}</td>
                <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>
                  {r.status === "running"
                    ? t("overview.status.running", { done: r.cases_done, total: r.cases_total })
                    : r.status === "failed"
                      ? t("overview.status.failed")
                      : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
