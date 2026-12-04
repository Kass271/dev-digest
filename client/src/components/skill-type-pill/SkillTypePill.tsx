/* SkillTypePill — tinted "rubric / convention / security / custom" pill and
   the Sparkles type tile. Shared by the Skills Lab and the Agent Skills tab. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPE } from "../../lib/skills";

export function SkillTypePill({ type, large }: { type: SkillType; large?: boolean }) {
  const t = useTranslations("skills");
  const { color, labelKey } = SKILL_TYPE[type] ?? SKILL_TYPE.custom;
  return (
    <span
      style={{
        fontSize: 10.5,
        fontWeight: 600,
        color,
        background: color + "1a",
        padding: large ? "2px 8px" : "1px 7px",
        borderRadius: large ? 5 : 4,
        whiteSpace: "nowrap",
      }}
    >
      {t(labelKey)}
    </span>
  );
}

export function SkillTypeTile({ type, size = 26 }: { type: SkillType; size?: number }) {
  const { color } = SKILL_TYPE[type] ?? SKILL_TYPE.custom;
  return (
    <div
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: 7,
        background: color + "1f",
        color,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
      }}
    >
      <Icon.Sparkles size={Math.round(size * 0.55)} />
    </div>
  );
}
