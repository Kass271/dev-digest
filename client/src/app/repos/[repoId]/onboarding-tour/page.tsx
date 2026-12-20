/* Onboarding Tour — /repos/:repoId/onboarding-tour. A generated guide to one
   repository (`/onboarding` stays the add-repository screen). */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { OnboardingTourView } from "./_components/OnboardingTourView";

export default function OnboardingTourPage() {
  const t = useTranslations("onboarding");
  const { repoId } = useParams<{ repoId: string }>();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const repo = activeRepo?.id === repoId ? activeRepo : null;
  const crumb = [...(repo ? [{ label: repo.full_name, mono: true }] : []), { label: t("title") }];

  return (
    <AppShell crumb={crumb}>
      {repoNotFound ? <RepoNotFound /> : <OnboardingTourView key={repoId} repoId={repoId} repo={repo} />}
    </AppShell>
  );
}
