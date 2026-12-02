/* /skills — Skills Lab (S1): skill card list + "Select a skill" prompt. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState } from "@devdigest/ui";
import { AppShell } from "../../components/app-shell";
import { SkillsLayout } from "./_components/SkillsLayout";
import { SkillListPanel } from "./_components/SkillListPanel";
import { DEFAULT_SKILL_TAB } from "./constants";

export default function SkillsPage() {
  const t = useTranslations("skills");
  const router = useRouter();
  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      <SkillsLayout list={<SkillListPanel onSelect={(id) => router.push(`/skills/${id}?tab=${DEFAULT_SKILL_TAB}`)} />}>
        <EmptyState icon="Sparkles" title={t("page.selectPrompt.title")} body={t("page.selectPrompt.body")} />
      </SkillsLayout>
    </AppShell>
  );
}
