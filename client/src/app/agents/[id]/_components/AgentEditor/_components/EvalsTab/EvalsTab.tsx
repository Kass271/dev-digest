/* EvalsTab — agent editor "Evals" tab: latest metrics, eval cases with
   Run / Edit / Delete, run history + compare. The container composes the T3
   hooks; display comes from the shared eval components. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Icon, IconBtn, Skeleton } from "@devdigest/ui";
import type { Agent, EvalCaseListItem } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  useDeleteEvalCase,
  useEvalCases,
  useEvalDashboard,
  useEvalRun,
  useStartEvalRun,
} from "@/lib/hooks/evals";
import { CompareRunsLoader, MetricCards, NullValue, RecentRunsTable } from "@/components/eval";
import { EvalCaseEditor } from "@/components/eval-case-editor";
import { caseChip, expectedFindings, passedCount, pickRunning } from "./helpers";

type EditorState = { mode: "new" } | { mode: "edit"; evalCase: EvalCaseListItem } | null;

const STATUS_ICON = {
  passed: { icon: "CheckCircle", color: "var(--ok, #10b981)" },
  failed: { icon: "XCircle", color: "var(--crit, #ef4444)" },
  error: { icon: "AlertTriangle", color: "var(--warn, #f59e0b)" },
  never_run: { icon: "Dot", color: "var(--text-muted)" },
} as const;

export function EvalsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("eval");
  const tUi = useTranslations("evalUi");
  const cases = useEvalCases(agent.id);
  const dashboard = useEvalDashboard(agent.id);
  const startRun = useStartEvalRun(agent.id);
  const del = useDeleteEvalCase();

  const [runId, setRunId] = React.useState<string | null>(null);
  const [editor, setEditor] = React.useState<EditorState>(null);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [compare, setCompare] = React.useState<[string, string] | null>(null);
  const [runError, setRunError] = React.useState<string | null>(null);

  const listedRunning = dashboard.data?.recent_runs.find((r) => r.status === "running")?.id ?? null;
  const polled = useEvalRun(runId ?? listedRunning);
  const running = pickRunning(polled.data, dashboard.data?.recent_runs);
  const busy = startRun.isPending || running !== null;

  const rows = cases.data ?? [];
  const noCases = rows.length === 0;

  const start = (caseIds?: string[]) => {
    setRunError(null);
    startRun.mutate(caseIds, {
      onSuccess: (run) => setRunId(run.id),
      onError: (e) => {
        const code = e instanceof ApiError ? e.code : undefined;
        setRunError(code && t.has(`evalsTab.errors.${code}`) ? t(`evalsTab.errors.${code}`) : t("evalsTab.runError"));
      },
    });
  };

  const onDelete = (c: EvalCaseListItem) => {
    if (window.confirm(t("evalsTab.confirmDelete", { name: c.name }))) del.mutate(c.id);
  };

  const current = dashboard.data?.current ?? null;
  const runAllLabel = startRun.isPending
    ? t("evalsTab.starting")
    : running
      ? t("evalsTab.runningProgress", { done: running.cases_done, total: running.cases_total })
      : t("evalsTab.runAll");

  return (
    <div style={{ padding: "20px 28px", display: "flex", flexDirection: "column", gap: 20 }}>
      <section aria-label={t("evalsTab.metricsHeading")}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
          <h2 style={{ fontSize: 12, letterSpacing: 1, color: "var(--text-muted)", flex: 1 }}>{t("evalsTab.metricsHeading")}</h2>
          <Link href={`/eval/${agent.id}`} style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
            {t("evalsTab.viewDashboard")}
          </Link>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "3fr 1fr", gap: 14 }}>
          <MetricCards
            current={current}
            delta={dashboard.data?.delta ?? { recall: null, precision: null, citation_accuracy: null }}
          />
          <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 14, background: "var(--bg-surface)" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)", letterSpacing: 1 }}>{t("evalsTab.tracesPassed")}</div>
            <div style={{ fontSize: 28, fontWeight: 700, marginTop: 8 }}>
              {current && current.cases_passed != null ? `${current.cases_passed}/${current.cases_total}` : <NullValue reason={tUi("null.noRuns")} />}
            </div>
          </div>
        </div>
      </section>

      <section aria-label={t("evalsTab.casesHeading")}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <h2 style={{ fontSize: 17, fontWeight: 700 }}>{t("evalsTab.casesHeading")}</h2>
          {!noCases && (
            <span style={{ fontSize: 12, color: "var(--ok, #10b981)" }}>
              {t("evalsTab.passing", { passed: passedCount(rows), total: rows.length })}
            </span>
          )}
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <Button icon="Play" disabled={noCases || busy} onClick={() => start()}>
              {runAllLabel}
            </Button>
            <Button kind="primary" icon="Plus" onClick={() => setEditor({ mode: "new" })}>
              {t("evalsTab.newCase")}
            </Button>
          </div>
        </div>
        {runError && (
          <p role="alert" style={{ fontSize: 12.5, color: "var(--crit, #ef4444)", marginBottom: 8 }}>
            {runError}
          </p>
        )}

        {cases.isLoading ? (
          <div role="status" aria-label={t("evalsTab.loading")} style={{ display: "grid", gap: 8 }}>
            <Skeleton height={56} />
            <Skeleton height={56} />
          </div>
        ) : cases.isError ? (
          <ErrorState title={t("evalsTab.loadError")} onRetry={() => cases.refetch()} />
        ) : noCases ? (
          <EmptyState
            icon="FlaskConical"
            title={t("evalsTab.empty")}
            cta={t("evalsTab.newCase")}
            onCta={() => setEditor({ mode: "new" })}
          />
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
            {rows.map((c) => (
              <CaseRow key={c.id} c={c} busy={busy} onRun={() => start([c.id])} onEdit={() => setEditor({ mode: "edit", evalCase: c })} onDelete={() => onDelete(c)} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("evalsTab.history")}>
        <h2 style={{ fontSize: 12, letterSpacing: 1, color: "var(--text-muted)", marginBottom: 10 }}>{t("evalsTab.history")}</h2>
        <RecentRunsTable
          runs={dashboard.data?.recent_runs ?? []}
          selectedIds={selected}
          onSelectedIdsChange={setSelected}
          onCompare={setCompare}
        />
      </section>

      {compare && <CompareRunsLoader ids={compare} onClose={() => setCompare(null)} />}
      {editor && (
        <EvalCaseEditor
          agentId={agent.id}
          agentName={agent.name}
          evalCase={editor.mode === "edit" ? editor.evalCase : undefined}
          onClose={() => setEditor(null)}
          onRunStarted={(run) => setRunId(run.id)}
        />
      )}
    </div>
  );
}

function CaseRow({
  c,
  busy,
  onRun,
  onEdit,
  onDelete,
}: {
  c: EvalCaseListItem;
  busy: boolean;
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("eval");
  const st = STATUS_ICON[c.status];
  const I = Icon[st.icon];
  const chip = caseChip(c);
  const detail =
    c.status === "never_run"
      ? t("evalsTab.neverRun")
      : c.status === "error"
        ? t("evalsTab.runErrored")
        : t("evalsTab.expected", {
            count: expectedFindings(c),
            got: c.got == null ? t("evalsTab.gotUnknown") : c.got,
          });
  return (
    <li
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "10px 14px",
        border: "1px solid var(--border)",
        borderRadius: 10,
        background: "var(--bg-surface)",
      }}
    >
      <span role="img" aria-label={t(`evalsTab.status.${c.status}`)} style={{ color: st.color, display: "inline-flex" }}>
        <I size={18} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>{c.name}</div>
        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{detail}</div>
      </div>
      <span className="mono" style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 6, background: "var(--bg-hover)", color: "var(--text-secondary)" }}>
        {chip.kind === "empty" ? t("evalsTab.chipEmpty") : chip.text}
      </span>
      <div style={{ display: "flex", gap: 2 }}>
        <button
          type="button"
          title={t("evalsTab.runCase", { name: c.name })}
          aria-label={t("evalsTab.runCase", { name: c.name })}
          disabled={busy}
          onClick={onRun}
          style={{
            width: 30,
            height: 30,
            display: "inline-grid",
            placeItems: "center",
            borderRadius: 6,
            border: "1px solid transparent",
            background: "transparent",
            color: "var(--text-secondary)",
            opacity: busy ? 0.4 : 1,
          }}
        >
          <Icon.Play size={15} />
        </button>
        <IconBtn icon="Edit" label={t("evalsTab.editCase", { name: c.name })} onClick={onEdit} />
        <IconBtn icon="Trash" danger label={t("evalsTab.deleteCase", { name: c.name })} onClick={onDelete} />
      </div>
    </li>
  );
}
