/* IntentPanel — the derived PR intent on the Overview tab. Never derives on its
   own: the user clicks "Derive intent" / "Re-derive". Everything rendered here
   is model- or author-generated, so it is shown as PLAIN TEXT (no links, no
   HTML) — unresolved references in particular are never clickable. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, SectionLabel, Skeleton } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { useDeriveIntent, usePrIntent } from "@/lib/hooks/intent";
import { LEVEL_COLORS, MAX_LIST_ITEMS } from "./constants";
import { s } from "./styles";

function TextList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 style={s.listTitle}>{title}</h4>
      <ul style={s.list}>
        {items.slice(0, MAX_LIST_ITEMS).map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

/** True when neither the description nor an issue/doc backs the intent. */
function isInferredOnly(r: PrIntentRecord) {
  return !r.sources.some((x) => x.kind === "pr_description" || x.kind === "issue" || x.kind === "doc");
}

export function IntentPanel({ prId }: { prId: string }) {
  const t = useTranslations("prReview");
  const q = usePrIntent(prId);
  const derive = useDeriveIntent(prId);
  const rec = q.data?.intent ?? null;
  const stale = q.data?.stale ?? false;
  const cached = q.data?.cached ?? false;

  const action = (label: string, force: boolean, kind: "primary" | "secondary") => (
    <Button
      type="button"
      kind={kind}
      size="sm"
      icon="RefreshCw"
      disabled={derive.isPending}
      onClick={() => derive.mutate({ force })}
    >
      {derive.isPending ? t("intent.deriving") : label}
    </Button>
  );

  let body: React.ReactNode;
  if (q.isLoading) {
    body = <Skeleton height={48} />;
  } else if (q.isError) {
    body = <p style={s.error}>{t("intent.loadError")}</p>;
  } else if (!rec) {
    body = (
      <>
        <strong>{t("intent.empty")}</strong>
        <p style={s.hint}>{t("intent.emptyHint")}</p>
        <div>{action(t("intent.derive"), false, "primary")}</div>
      </>
    );
  } else {
    const c = LEVEL_COLORS[rec.confidence_level];
    const pct = Math.round(rec.confidence * 100);
    body = (
      <>
        <div style={s.head}>
          <Badge>{t(`intent.type.${rec.type}`)}</Badge>
          <Badge color={c.color} bg={c.bg}>
            {t("intent.confidence", { level: t(`intent.level.${rec.confidence_level}`), pct })}
          </Badge>
          {cached && <Badge>{t("intent.cached")}</Badge>}
          <span style={s.spacer} />
          {action(t("intent.rederive"), true, "secondary")}
        </div>
        <p style={s.summary}>{rec.intent}</p>
        {isInferredOnly(rec) && <p style={s.hint}>{t("intent.inferredHint")}</p>}
        {stale && <p style={s.notice}>{t("intent.stale")}</p>}
        <div style={s.columns}>
          <TextList title={t("intent.inScope")} items={rec.in_scope} />
          <TextList title={t("intent.outOfScope")} items={rec.out_of_scope} />
          <TextList title={t("intent.acceptance")} items={rec.acceptance} />
        </div>
        <TextList
          title={t("intent.sources")}
          items={rec.sources.map((x) => `${t(`intent.sourceKind.${x.kind}`)} — ${x.ref}`)}
        />
        <TextList
          title={t("intent.unresolved")}
          items={rec.unresolved_refs.map((u) => `${t(`intent.unresolvedKind.${u.kind}`)} — ${u.ref}`)}
        />
        <div style={s.meta}>
          {[
            t("intent.meta", {
              model: rec.model ? `${rec.provider ?? "?"}/${rec.model}` : "—",
              when: new Date(rec.derived_at).toLocaleString(),
            }),
            rec.cost_usd != null ? t("intent.cost", { cost: rec.cost_usd.toFixed(4) }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </>
    );
  }

  return (
    <section>
      <SectionLabel icon="Sparkles">{t("intent.title")}</SectionLabel>
      <div style={s.box}>
        {body}
        {derive.isError && <p style={s.error}>{t("intent.deriveError")}</p>}
      </div>
    </section>
  );
}
