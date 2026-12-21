/* AgentEvalDashboard — /eval/:agentId. Range in ?days=, agent selector, alert
   banner, metric cards, trend chart and run history with Compare. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Icon, SelectInput, Skeleton } from "@devdigest/ui";
import type { EvalDashboard } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { CompareRunsLoader, MetricCards, RecentRunsTable, TrendChart } from "@/components/eval";
import { ApiError } from "@/lib/api";
import { EVAL_LIMITS_MIRROR } from "@/lib/evals";
import { useAgent, useAgents } from "@/lib/hooks/agents";
import { useEvalDashboard, useEvalRun, useStartEvalRun } from "@/lib/hooks/evals";
import { alertSentence, parseDays, type Translate } from "./helpers";

export function AgentEvalDashboard({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  const router = useRouter();
  const search = useSearchParams();
  const days = parseDays(search.get("days"));

  const agent = useAgent(agentId);
  const agents = useAgents();
  const dash = useEvalDashboard(agentId, days);
  const startRun = useStartEvalRun(agentId);
  const [runId, setRunId] = React.useState<string | null>(null);
  const [runError, setRunError] = React.useState<string | null>(null);

  const listedRunning = dash.data?.recent_runs.find((r) => r.status === "running") ?? null;
  const polled = useEvalRun(runId ?? listedRunning?.id);
  const running = polled.data?.status === "running" ? polled.data : listedRunning;
  const busy = startRun.isPending || running !== null;

  const go = (id: string, d: number) => router.push(`/eval/${id}?days=${d}`);
  const setDays = (d: number) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("days", String(d));
    router.replace(`/eval/${agentId}?${sp.toString()}`);
  };

  const onRun = () => {
    setRunError(null);
    startRun.mutate(undefined, {
      onSuccess: (run) => setRunId(run.id),
      onError: (e) => {
        const code = e instanceof ApiError ? e.code : undefined;
        setRunError(code && t.has(`dashboard.errors.${code}`) ? t(`dashboard.errors.${code}`) : t("dashboard.runError"));
      },
    });
  };

  const name = agent.data?.name ?? "";
  const crumb = [
    { label: t("dashboard.crumbSkillsLab") },
    { label: t("dashboard.crumbEvalDashboard"), href: "/eval" },
    { label: name || "…" },
  ];
  const runLabel = startRun.isPending
    ? t("dashboard.starting")
    : running
      ? t("dashboard.runningProgress", { done: running.cases_done, total: running.cases_total })
      : t("dashboard.runEval");

  return (
    <AppShell crumb={crumb}>
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 32px", display: "flex", flexDirection: "column", gap: 18 }}>
        <Link href="/eval" style={{ fontSize: 13, color: "var(--text-secondary)", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon.ChevronLeft size={14} />
          {t("dashboard.back")}
        </Link>

        <header style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <h1 style={{ fontSize: 24, fontWeight: 700 }}>{name}</h1>
              {agent.data && (
                <span className="mono" style={{ fontSize: 12, padding: "2px 8px", borderRadius: 6, border: "1px solid var(--border)", color: "var(--text-muted)" }}>
                  {agent.data.model}
                </span>
              )}
            </div>
            {dash.data && (
              <p style={{ fontSize: 13.5, color: "var(--text-secondary)", marginTop: 4 }}>
                {t("dashboard.subtitle", { runs: dash.data.recent_runs.length, cases: dash.data.cases_total })}
              </p>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <SelectInput
              mono={false}
              ariaLabel={t("dashboard.agentSelector")}
              value={agentId}
              onChange={(id) => go(id, days)}
              options={(agents.data ?? []).map((a) => ({ value: a.id, label: a.name }))}
            />
            <SelectInput
              mono={false}
              ariaLabel={t("dashboard.rangeSelector")}
              value={String(days)}
              onChange={(v) => setDays(parseDays(v))}
              options={EVAL_LIMITS_MIRROR.rangeDays.map((d) => ({ value: String(d), label: t("dashboard.range", { days: d }) }))}
            />
            <Button kind="primary" icon="Play" disabled={busy} loading={startRun.isPending} onClick={onRun}>
              {runLabel}
            </Button>
          </div>
        </header>
        {runError && (
          <p role="alert" style={{ fontSize: 12.5, color: "var(--crit, #ef4444)" }}>
            {runError}
          </p>
        )}

        {dash.isLoading ? (
          <div role="status" aria-label={t("dashboard.loading")} style={{ display: "grid", gap: 12 }}>
            <Skeleton height={90} />
            <Skeleton height={240} />
          </div>
        ) : dash.isError || !dash.data ? (
          <ErrorState title={t("dashboard.loadError")} onRetry={() => dash.refetch()} />
        ) : (
          <DashboardBody key={`${agentId}:${days}`} data={dash.data} days={days} />
        )}
      </div>
    </AppShell>
  );
}

/** Keyed by agent + range, so the Compare selection resets when either changes. */
function DashboardBody({ data, days }: { data: EvalDashboard; days: number }) {
  const t = useTranslations("eval");
  const [selected, setSelected] = React.useState<string[]>([]);
  const [compare, setCompare] = React.useState<[string, string] | null>(null);
  const scoped: Translate = (key, values) => t(`dashboard.${key}` as never, values as never);
  const noRuns = data.recent_runs.length === 0;
  const last = data.trend.slice(-EVAL_LIMITS_MIRROR.sparklineRuns);
  const sparklines = {
    recall: last.map((p) => p.recall),
    precision: last.map((p) => p.precision),
    citation_accuracy: last.map((p) => p.citation_accuracy),
  };

  return (
    <>
      {data.alert && (
        <div
          role="status"
          data-kind={data.alert.kind}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 16px",
            borderRadius: 8,
            fontSize: 13.5,
            border: `1px solid ${data.alert.kind === "regression" ? "var(--warn, #f59e0b)" : "var(--info, #3b82f6)"}`,
            background: data.alert.kind === "regression" ? "rgba(245,158,11,0.08)" : "rgba(59,130,246,0.08)",
          }}
        >
          {data.alert.kind === "regression" ? <Icon.AlertTriangle size={16} /> : <Icon.Info size={16} />}
          <span>{alertSentence(data.alert, scoped)}</span>
        </div>
      )}

      <MetricCards current={data.current} delta={data.delta} sparklines={sparklines} />

      {noRuns ? (
        <p style={{ fontSize: 14, color: "var(--text-muted)", padding: "24px 0" }}>{t("dashboard.noRuns", { days })}</p>
      ) : (
        <>
          <section aria-label={t("dashboard.metricTrend")}>
            <h2 style={H2}>{t("dashboard.metricTrend")}</h2>
            <TrendChart points={data.trend} />
          </section>
          <section aria-label={t("dashboard.recentRuns")}>
            <h2 style={H2}>{t("dashboard.recentRuns")}</h2>
            <RecentRunsTable runs={data.recent_runs} selectedIds={selected} onSelectedIdsChange={setSelected} onCompare={setCompare} />
          </section>
        </>
      )}
      {compare && <CompareRunsLoader ids={compare} onClose={() => setCompare(null)} />}
    </>
  );
}

const H2: React.CSSProperties = { fontSize: 12, letterSpacing: 1, color: "var(--text-muted)", marginBottom: 10 };
