/* SkillHeader — type-tinted Sparkles tile, mono name, type pill, vN badge. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypePill, SkillTypeTile } from "../../../../../components/skill-type-pill";

export function SkillHeader({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 0", flexShrink: 0 }}>
      <SkillTypeTile type={skill.type} />
      <h1 className="mono" style={{ fontSize: 16, fontWeight: 700 }}>
        {skill.name}
      </h1>
      <SkillTypePill type={skill.type} large />
      <Badge color="var(--text-secondary)" icon="GitCommit">
        {t("editor.version", { version: skill.version })}
      </Badge>
      {!skill.enabled && <Badge color="var(--text-muted)">{t("detail.disabled")}</Badge>}
    </div>
  );
}
