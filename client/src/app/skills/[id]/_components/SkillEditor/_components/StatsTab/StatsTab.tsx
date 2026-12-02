/* StatsTab — "USED BY" stat + the list of agents linking this skill, each
   with an Open link to /agents/:id. Other design metrics are out of scope. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card, EmptyState, Icon, SectionLabel } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import { s } from "./styles";

export function StatsTab({ skill }: { skill: SkillDetail }) {
  const t = useTranslations("skills");
  const usedBy = skill.used_by ?? [];
  if (usedBy.length === 0) {
    return <EmptyState icon="BarChart" title={t("stats.emptyTitle")} body={t("stats.emptyBody")} />;
  }
  return (
    <div style={s.wrap}>
      <div style={s.stat}>
        <span style={s.statLabel}>{t("stats.usedBy")}</span>
        <div style={s.statValueRow}>
          <span className="tnum" style={s.statValue}>
            {usedBy.length}
          </span>
          <span style={s.statSuffix}>{t("stats.agentsSuffix", { count: usedBy.length })}</span>
        </div>
      </div>
      <Card>
        <SectionLabel icon="Cpu">{t("stats.agentsUsing")}</SectionLabel>
        <ul style={s.list}>
          {usedBy.map((a) => (
            <li key={a.agent_id} style={s.row}>
              <div style={s.agentIcon}>
                <Icon.Cpu size={12} />
              </div>
              <span style={s.agentName}>{a.name}</span>
              <Link href={`/agents/${a.agent_id}?tab=skills`} className="mono" style={s.open}>
                {t("stats.open")}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
