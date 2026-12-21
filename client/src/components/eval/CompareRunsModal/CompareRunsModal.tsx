/* CompareRunsModal — two runs side by side, older → newer. Props only.
   Prompt text is untrusted: every line renders as a React text child. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRunDetail } from "@devdigest/shared";
import { Modal } from "@devdigest/ui";
import { NullValue } from "../NullValue";
import {
  caseFlips,
  configDiffs,
  formatAmount,
  formatAmountDelta,
  formatDateTime,
  formatPercent,
  formatPoints,
  lineDiff,
  orderRuns,
  pointsBetween,
  shortDataset,
} from "../helpers";

const section: React.CSSProperties = { padding: "14px 24px", borderTop: "1px solid var(--border)" };
const heading: React.CSSProperties = { fontSize: 11, letterSpacing: "0.06em", color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 };

function Card({ label, text }: { label: string; text: React.ReactNode }) {
  return (
    <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border)", borderRadius: 8, padding: "10px 12px" }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>{label}</div>
      <div className="tnum" style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>{text}</div>
    </div>
  );
}

export function CompareRunsModal({
  runA,
  runB,
  onClose,
  timeZone,
}: {
  runA: EvalRunDetail;
  runB: EvalRunDetail;
  onClose: () => void;
  timeZone?: "UTC";
}) {
  const t = useTranslations("evalUi");
  const [from, to] = orderRuns(runA, runB);
  const diff = lineDiff(from.config.system_prompt, to.config.system_prompt);
  const configs = configDiffs(from.config, to.config);
  const flips = caseFlips(from, to);
  const unknown = <NullValue reason={t("null.notMeasured")} />;

  const pctCard = (a: number | null, b: number | null) => {
    const pa = formatPercent(a);
    const pb = formatPercent(b);
    if (pa == null || pb == null) return unknown;
    return `${pa} → ${pb}${formatPoints(pointsBetween(a, b)) ? " " + formatPoints(pointsBetween(a, b)) : ""}`;
  };
  const costA = formatAmount(from.cost_usd);
  const costB = formatAmount(to.cost_usd);
  const costDelta = formatAmountDelta(from.cost_usd, to.cost_usd);
  const costNull = <NullValue reason={t("null.costUnknown")} />;

  return (
    <Modal
      width={820}
      onClose={onClose}
      title={t("compare.title", { from: from.agent_version, to: to.agent_version })}
      subtitle={t("compare.subtitle", {
        agent: to.agent_name,
        fromDate: formatDateTime(from.started_at, timeZone),
        toDate: formatDateTime(to.started_at, timeZone),
      })}
    >
      {from.dataset_version !== to.dataset_version && (
        <div role="alert" style={{ ...section, borderTop: "none", background: "var(--bg-hover)", fontSize: 13 }}>
          {t("compare.datasetWarning", { from: shortDataset(from.dataset_version), to: shortDataset(to.dataset_version) })}
        </div>
      )}

      <div style={{ ...section, borderTop: "none", display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 10 }}>
        <Card label={t("metrics.recall")} text={pctCard(from.recall, to.recall)} />
        <Card label={t("metrics.precision")} text={pctCard(from.precision, to.precision)} />
        <Card label={t("metrics.citation")} text={pctCard(from.citation_accuracy, to.citation_accuracy)} />
        <Card
          label={t("metrics.cost")}
          text={costA == null || costB == null ? costNull : `${costA} → ${costB}${costDelta ? " " + costDelta : ""}`}
        />
        <Card
          label={t("metrics.invalidCitations")}
          text={
            from.invalid_citations == null || to.invalid_citations == null
              ? unknown
              : `${from.invalid_citations} → ${to.invalid_citations}`
          }
        />
      </div>

      <section style={section} aria-label={t("compare.promptDiff")}>
        <div style={heading}>{t("compare.promptDiff")}</div>
        {diff.kind === "too_large" ? (
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("compare.promptTooLarge")}</div>
        ) : !diff.changed ? (
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("compare.promptUnchanged")}</div>
        ) : (
          <div className="mono" style={{ fontSize: 12, border: "1px solid var(--border)", borderRadius: 6, overflow: "auto", maxHeight: 280 }}>
            {diff.lines.map((l, i) => (
              <div
                key={i}
                data-line={l.type}
                title={l.type === "added" ? t("compare.added") : l.type === "removed" ? t("compare.removed") : undefined}
                style={{
                  display: "flex",
                  gap: 8,
                  padding: "1px 8px",
                  whiteSpace: "pre-wrap",
                  background:
                    l.type === "added" ? "rgba(16,185,129,0.12)" : l.type === "removed" ? "rgba(239,68,68,0.12)" : undefined,
                }}
              >
                <span aria-hidden="true" style={{ width: 10, flex: "none" }}>
                  {l.type === "added" ? "+" : l.type === "removed" ? "−" : " "}
                </span>
                <span>{l.text}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={section} aria-label={t("compare.config")}>
        <div style={heading}>{t("compare.config")}</div>
        {configs.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("compare.configUnchanged")}</div>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {configs.map((c) => (
              <li key={c.field}>
                {t(`compare.${c.field}`)}: {c.changes.join(", ")}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section style={section} aria-label={t("compare.flips")}>
        <div style={heading}>{t("compare.flips")}</div>
        {flips.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("compare.noFlips")}</div>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {flips.map((f) => (
              <li key={f.case_id}>
                {f.case_name}
                {f.case_deleted ? ` ${t("compare.caseDeleted")}` : ""}:{" "}
                {f.from ? t(`caseStatus.${f.from}`) : t("compare.flipMissing")} →{" "}
                {f.to ? t(`caseStatus.${f.to}`) : t("compare.flipMissing")}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
}
