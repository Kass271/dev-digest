/* OnboardingTourView — /repos/:repoId/onboarding-tour body: empty, generating
   and ready states, header actions, "On this page" and the five sections. */
"use client";

import React from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { OnboardingSectionId, OnboardingTour } from "@devdigest/shared";
import { useGenerateOnboardingTour, useOnboardingTour } from "@/lib/hooks/onboarding";
import { ONBOARDING_ESTIMATED_TOKENS, ONBOARDING_SECTIONS, onboardingErrorKey } from "@/lib/onboarding";
import type { Repo } from "@/lib/types";
import { ArchitectureBody } from "../ArchitectureBody";
import { FileList } from "../FileList";
import { FirstTasks } from "../FirstTasks";
import { ReadingPath } from "../ReadingPath";
import { RunSteps } from "../RunSteps";
import { TourSection } from "../TourSection";
import { useCopyFeedback } from "../../useCopyFeedback";
import { metaKey, repoShortName, showIndexHint } from "./helpers";
import { useActiveSection } from "./useActiveSection";
import { s } from "./styles";

type TourRepo = Pick<Repo, "full_name" | "default_branch">;

const SECTION_IDS = ONBOARDING_SECTIONS.map((section) => section.id);

export function OnboardingTourView({ repoId, repo }: { repoId: string; repo: TourRepo | null }) {
  const t = useTranslations("onboarding");
  const format = useFormatter();
  const tourQ = useOnboardingTour(repoId);
  const generate = useGenerateOnboardingTour(repoId);
  const share = useCopyFeedback();
  const data = tourQ.data;
  const activeId = useActiveSection(SECTION_IDS, !!data?.tour);

  if (!data) {
    if (!tourQ.isError) {
      return (
        <div style={s.state}>
          <Skeleton height={200} />
        </div>
      );
    }
    const key = onboardingErrorKey(tourQ.error);
    return (
      <ErrorState
        title={t("loadError.title")}
        body={key && key !== "loadError.title" ? <ErrorText errorKey={key} /> : undefined}
        onRetry={() => void tourQ.refetch()}
      />
    );
  }

  const busy = generate.isPending || data.generating;
  const start = () => generate.mutate();
  const errorKey = generate.error && !busy ? onboardingErrorKey(generate.error) : null;
  const banner = errorKey && (
    <div role="alert" style={s.banner}>
      <ErrorText errorKey={errorKey} />
    </div>
  );
  const tour = data.tour;

  if (!tour) {
    return (
      <div style={s.state}>
        {banner}
        <EmptyState
          icon="Boxes"
          title={t("generate.title")}
          body={
            <>
              {t("generate.body", { tokens: ONBOARDING_ESTIMATED_TOKENS })}
              {busy && (
                <p role="status" style={s.progress}>
                  {t("generate.progress")}
                </p>
              )}
            </>
          }
          cta={busy ? t("generate.generating") : t("generate.cta")}
          onCta={start}
          ctaLoading={busy}
        />
      </div>
    );
  }

  return (
    <div style={s.page}>
      <div style={s.aside}>
        <nav aria-label={t("toc")} style={s.toc}>
          <div style={s.tocTitle}>{t("toc")}</div>
          {ONBOARDING_SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              aria-current={section.id === activeId ? "location" : undefined}
              style={s.tocLink(section.id === activeId)}
            >
              {t(section.labelKey)}
            </a>
          ))}
        </nav>
      </div>
      <div style={s.main}>
        <header style={s.header}>
          <div style={s.headerText}>
            <h1 style={s.h1}>{t("header.title", { repo: repo ? repoShortName(repo.full_name) : repoId })}</h1>
            <p style={s.meta}>
              {t(metaKey(tour.files_indexed), {
                files: tour.files_indexed ?? 0,
                relative: format.relativeTime(new Date(tour.generated_at), new Date()),
              })}
            </p>
          </div>
          <Button kind="ghost" size="sm" icon="RefreshCw" loading={busy} onClick={start}>
            {busy ? t("actions.regenerating") : t("actions.regenerate")}
          </Button>
          <Button kind="secondary" size="sm" icon="Link" onClick={() => void share.copy("link", window.location.href)}>
            <span aria-live="polite">{share.copiedKey ? t("actions.linkCopied") : t("actions.shareLink")}</span>
          </Button>
        </header>
        {showIndexHint(data, generate.isPending) && (
          <div role="note" style={s.hint}>
            <span>{t("indexChanged.message")}</span>
            <Button kind="secondary" size="sm" onClick={start}>
              {t("indexChanged.action")}
            </Button>
          </div>
        )}
        {banner}
        {ONBOARDING_SECTIONS.map((section) => (
          <TourSection key={section.id} id={section.id} icon={section.icon} title={t(section.labelKey)}>
            <SectionBody id={section.id} tour={tour} repo={repo} />
          </TourSection>
        ))}
      </div>
    </div>
  );
}

function ErrorText({ errorKey }: { errorKey: NonNullable<ReturnType<typeof onboardingErrorKey>> }) {
  const t = useTranslations("onboarding");
  if (errorKey !== "errors.missingKey") return <>{t(errorKey)}</>;
  return (
    <>
      {t.rich(errorKey, {
        link: (chunks) => (
          <Link href="/settings/api-keys" style={s.bannerLink}>
            {chunks}
          </Link>
        ),
      })}
    </>
  );
}

function SectionBody({ id, tour, repo }: { id: OnboardingSectionId; tour: OnboardingTour; repo: TourRepo | null }) {
  switch (id) {
    case "architecture_overview":
      return <ArchitectureBody {...tour.architecture_overview} />;
    case "critical_paths":
      return <FileList files={tour.critical_paths.files} repo={repo} />;
    case "how_to_run":
      return <RunSteps steps={tour.how_to_run.steps} />;
    case "guided_reading":
      return <ReadingPath files={tour.guided_reading.files} repo={repo} />;
    case "first_tasks":
      return <FirstTasks tasks={tour.first_tasks.tasks} />;
  }
}
