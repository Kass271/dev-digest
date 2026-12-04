/* SkillCard — type tile, mono name, enabled toggle, description, type pill,
   source, "needs vetting" and the footer: version badge + "N agents" (always,
   incl. 0). `layout="grid"` drops the list spacing for the /skills card grid. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypePill, SkillTypeTile } from "@/components/skill-type-pill";
import { SKILL_SOURCE } from "@/lib/skills";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onClick,
  onToggle,
  layout = "list",
}: {
  skill: Skill;
  active?: boolean;
  /** "list" = stacked in the left column (bottom margin); "grid" = grid cell. */
  layout?: "list" | "grid";
  onClick?: () => void;
  onToggle?: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const src = SKILL_SOURCE[skill.source] ?? SKILL_SOURCE.manual;
  const SrcIcon = Icon[src.icon];
  const usedBy = skill.used_by_count ?? 0;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={active ? "true" : undefined}
      data-testid={`skill-card-${skill.id}`}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
      style={s.card(!!active, skill.enabled, layout === "grid")}
    >
      <div style={s.headerRow}>
        <SkillTypeTile type={skill.type} />
        <span className="mono" style={s.name}>
          {skill.name}
        </span>
        {onToggle && (
          <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Toggle on={skill.enabled} onChange={onToggle} size={14} ariaLabel={t("listItem.toggle", { name: skill.name })} />
          </div>
        )}
      </div>
      {skill.description && <div style={s.description}>{skill.description}</div>}
      <div style={s.metaRow}>
        <SkillTypePill type={skill.type} />
        <span style={s.source}>
          <SrcIcon size={11} />
          {t(src.labelKey)}
        </span>
        {skill.needs_vetting && (
          <span title={t("listItem.vettingTitle")}>
            <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle" style={s.vetting}>
              {t("listItem.needsVetting")}
            </Badge>
          </span>
        )}
      </div>
      <div style={s.footer}>
        <span className="mono tnum" style={s.version} data-testid="skill-card-version">
          <Icon.GitCommit size={11} />
          {t("card.version", { version: skill.version })}
        </span>
        <span className="tnum">{t("card.agents", { count: usedBy })}</span>
      </div>
    </div>
  );
}
