/* IntentSection — the PR intent step of one run's trace: status (derived /
   cached / failed / skipped + reason), summary, level, model, cost, sources and
   unresolved refs. All values are model/author text → plain text only. Renders
   nothing for traces recorded before the intent layer existed. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { IntentTraceSnapshot } from "@devdigest/shared";
import { s } from "../../styles";
import { TraceSection } from "../TraceSection";
import { Row } from "../atoms";

const STATUS_COLOR = {
  derived: { color: "var(--ok)", bg: "var(--ok-bg)" },
  cached: { color: "var(--accent-text)", bg: "var(--bg-hover)" },
  failed: { color: "var(--crit)", bg: "var(--crit-bg)" },
  skipped: { color: "var(--text-muted)", bg: "var(--bg-hover)" },
} as const;

export function IntentSection({ intent }: { intent: IntentTraceSnapshot | null | undefined }) {
  const t = useTranslations("runs");
  if (!intent) return null;
  const rec = intent.record ?? null;
  const c = STATUS_COLOR[intent.status];
  return (
    <TraceSection
      icon="FileText"
      title={t("trace.intent.title")}
      right={
        <Badge color={c.color} bg={c.bg}>
          {t(`trace.intent.status.${intent.status}`)}
        </Badge>
      }
    >
      <div style={s.configList}>
        {intent.reason && (
          <Row label={t("trace.intent.reasonLabel")}>
            <span className="mono" style={s.spec}>
              {intent.reason}
            </span>
          </Row>
        )}
        {rec && (
          <>
            <Row label={t("trace.intent.summary")}>
              <span>{rec.intent}</span>
            </Row>
            <Row label={t("trace.intent.type")}>
              <span className="mono" style={s.spec}>
                {rec.type}
              </span>
            </Row>
            <Row label={t("trace.intent.level")}>
              <span>
                {t("trace.intent.levelValue", {
                  level: rec.confidence_level,
                  pct: Math.round(rec.confidence * 100),
                })}
              </span>
            </Row>
            <Row label={t("trace.intent.model")}>
              <span className="mono" style={s.configModel}>
                {rec.model ? `${rec.provider ?? "?"}/${rec.model}` : "—"}
              </span>
            </Row>
            {rec.cost_usd != null && (
              <Row label={t("trace.intent.cost")}>
                <span>{t("trace.intent.costValue", { cost: rec.cost_usd.toFixed(4) })}</span>
              </Row>
            )}
            <Row label={t("trace.intent.sources")}>
              <div style={s.specsWrap}>
                {rec.sources.length === 0 ? (
                  <span style={s.specsNone}>{t("trace.intent.none")}</span>
                ) : (
                  rec.sources.map((src) => (
                    <span key={src.id} className="mono" style={s.spec}>
                      {src.id}
                    </span>
                  ))
                )}
              </div>
            </Row>
            <Row label={t("trace.intent.unresolved")}>
              <div style={s.specsWrap}>
                {rec.unresolved_refs.length === 0 ? (
                  <span style={s.specsNone}>{t("trace.intent.none")}</span>
                ) : (
                  rec.unresolved_refs.map((u, i) => (
                    <span key={i} className="mono" style={s.spec}>
                      {u.kind}: {u.ref}
                    </span>
                  ))
                )}
              </div>
            </Row>
          </>
        )}
      </div>
    </TraceSection>
  );
}
