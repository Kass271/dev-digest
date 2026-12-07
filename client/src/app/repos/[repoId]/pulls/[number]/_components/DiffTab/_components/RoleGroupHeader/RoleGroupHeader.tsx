"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { SmartDiffRole } from "@devdigest/shared";
import { ROLE_COLOR } from "../../constants";
import { s } from "./styles";

export function RoleGroupHeader({ role, count }: { role: SmartDiffRole; count: number }) {
  const t = useTranslations("prReview.smartDiff");
  return (
    <div style={s.wrap}>
      <span aria-hidden style={s.square(ROLE_COLOR[role])} />
      <span style={s.label}>{t(`role.${role}.label`)}</span>
      <span style={s.desc}>{t(`role.${role}.description`)}</span>
      <span style={s.count}>{t("filesCount", { count })}</span>
    </div>
  );
}
