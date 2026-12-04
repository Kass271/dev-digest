/* ConventionsView — /repos/:repoId/conventions body: heading, Run extraction /
   Re-scan (with a "Scanning…" state), candidate count and the ConventionCards.
   A 409 repo_not_indexed from the extractor renders an inline notice. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { useConventions, useExtractConventions } from "@/lib/hooks/conventions";
import { ConventionCard } from "../ConventionCard";
import { isRepoNotIndexed, shortRepoName } from "./helpers";
import { s } from "./styles";

export function ConventionsView({ repoId, repoName }: { repoId: string; repoName?: string | null }) {
  const t = useTranslations("conventions");
  const { data, isLoading, isError, refetch } = useConventions(repoId);
  const extract = useExtractConventions(repoId);
  const list = data ?? [];
  const scanning = extract.isPending;
  const run = () => extract.mutate();

  const extractError = extract.error;
  const notIndexed = isRepoNotIndexed(extractError);

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div style={s.headerText}>
          <h1 style={s.h1}>
            {t("page.headingPrefix")}
            <span className="mono" style={s.repo}>
              {repoName ? shortRepoName(repoName) : t("page.repoFallback")}
            </span>
          </h1>
          <p style={s.subtitle}>{t("page.subtitle")}</p>
        </div>
        {list.length > 0 && (
          <Button kind="secondary" size="sm" icon="RefreshCw" loading={scanning} onClick={run}>
            {scanning ? t("page.scanning") : t("page.rescan")}
          </Button>
        )}
      </div>

      {extractError && (
        <div role="alert" style={s.notice(notIndexed ? "warn" : "error")}>
          <Icon.AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={s.noticeTitle}>{notIndexed ? t("page.notIndexedTitle") : t("page.extractionFailed")}</div>
            <div style={s.noticeBody}>
              {notIndexed
                ? t("page.notIndexed")
                : extractError instanceof ApiError
                  ? extractError.message
                  : t("page.loadError")}
            </div>
          </div>
        </div>
      )}

      {scanning && <div style={s.scanning}>{t("page.scanningHint")}</div>}

      {isLoading && (
        <>
          <Skeleton height={150} style={s.skeleton} />
          <Skeleton height={150} style={s.skeleton} />
        </>
      )}
      {isError && <ErrorState title={t("page.loadErrorTitle")} body={t("page.loadError")} onRetry={() => refetch()} />}
      {!isLoading && !isError && list.length === 0 && (
        <EmptyState
          icon="ListChecks"
          title={t("page.empty.title")}
          body={t("page.empty.body")}
          cta={scanning ? t("page.scanning") : t("page.empty.cta")}
          onCta={run}
          ctaLoading={scanning}
        />
      )}
      {list.length > 0 && (
        <>
          <div style={s.count}>{t("page.candidateCount", { count: list.length })}</div>
          {list.map((c) => (
            <ConventionCard key={c.id} candidate={c} repoId={repoId} />
          ))}
        </>
      )}
    </div>
  );
}
