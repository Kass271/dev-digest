/* /skills — Skills Lab (S1): full-width grid of skill cards (like /agents).
   Clicking a card opens the editor at /skills/:id (left list + tabs). */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "../../components/app-shell";
import { SkillsGridView } from "./_components/SkillsGridView";
import { DEFAULT_SKILL_TAB } from "./constants";

export default function SkillsPage() {
  const t = useTranslations("skills");
  const router = useRouter();
  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      <SkillsGridView onSelect={(id) => router.push(`/skills/${id}?tab=${DEFAULT_SKILL_TAB}`)} />
    </AppShell>
  );
}
