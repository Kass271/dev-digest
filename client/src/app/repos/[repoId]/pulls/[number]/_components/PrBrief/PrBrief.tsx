/* PrBrief — the Why + Risk Brief section of the Overview tab. The brief is server
   state (usePrBrief); nothing is generated until the user asks. Everything the
   model wrote is rendered as plain text. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Icon, SectionLabel } from "@devdigest/ui";
import type { ReviewRecord } from "@devdigest/shared";
import { useGenerateBrief, usePrBrief } from "@/lib/hooks/brief";
import { BRIEF_NAV_MESSAGE_MS, briefErrorKey, type BriefErrorKey } from "@/lib/brief";
import { IntentPanel } from "../IntentPanel";
import { BlastRadiusPanel } from "../BlastRadiusPanel";
import { BriefHeader } from "./_components/BriefHeader";
import { BriefSkeleton } from "./_components/BriefSkeleton";
import { MissingNote } from "./_components/MissingNote";
import { ReviewFocus } from "./_components/ReviewFocus";
import { RiskAreas } from "./_components/RiskAreas";
import { headerReview } from "./helpers";
import { s } from "./styles";

interface PrBriefProps {
  prId: string;
  repoId: string;
  number: number | string;
  /** Paths of the PR's diff; other targets cannot be opened in Files changed. */
  diffPaths: string[];
  reviews: ReviewRecord[] | undefined;
  /** Open a file of the diff in Files changed. */
  onNavigate: (file: string, line?: number) => void;
  /** "owner/repo" and head SHA, for the Blast radius caller links. */
  repoFullName: string | null;
  headSha: string | null | undefined;
}

export function PrBrief({
  prId,
  repoId,
  number,
  diffPaths,
  reviews,
  onNavigate,
  repoFullName,
  headSha,
}: PrBriefProps) {
  const t = useTranslations("brief");
  const query = usePrBrief(prId);
  const generate = useGenerateBrief(prId);

  // Counts the refused navigations, so a repeated click restarts the message.
  const [refused, setRefused] = React.useState(0);
  React.useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(0), BRIEF_NAV_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [refused]);

  const open = (file: string, line?: number) => {
    if (diffPaths.includes(file)) onNavigate(file, line);
    else setRefused((n) => n + 1);
  };

  const brief = query.data?.brief ?? null;
  const busy = generate.isPending || !!query.data?.generating;
  const start = () => generate.mutate();
  const generateError = generate.error && !busy ? briefErrorKey(generate.error, "generate") : null;
  const loadError = query.isError ? briefErrorKey(query.error) : null;

  const intent = <IntentPanel prId={prId} />;
  const blast = <BlastRadiusPanel prId={prId} repoFullName={repoFullName} headSha={headSha} />;

  let top: React.ReactNode = null;
  if (query.isLoading) {
    top = <BriefSkeleton />;
  } else if (busy) {
    top = (
      <>
        <div style={s.generatingRow}>
          <Button kind="primary" icon="FileText" disabled>
            {t("generating")}
          </Button>
        </div>
        <BriefSkeleton />
      </>
    );
  } else if (!brief && query.data) {
    top = (
      <div style={s.empty}>
        <div style={s.emptyIcon}>
          <Icon.FileText size={24} />
        </div>
        <div style={s.emptyTitle}>{t("unavailable")}</div>
        <p style={s.emptyHint}>{t("unavailableHint")}</p>
        <Button kind="primary" icon="FileText" onClick={start}>
          {t("generate")}
        </Button>
      </div>
    );
  }

  return (
    <section aria-label={t("title")} aria-busy={busy || query.isLoading}>
      <SectionLabel icon="FileText">{t("title")}</SectionLabel>
      <div style={s.content}>
        {loadError && (
          <ErrorBanner errorKey={loadError}>
            <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => void query.refetch()}>
              {t("retry")}
            </Button>
          </ErrorBanner>
        )}
        {generateError && <ErrorBanner errorKey={generateError} />}

        {brief && !busy ? (
          <>
            <BriefHeader summary={brief.summary} review={headerReview(reviews)} onRegenerate={start} />
            {query.data?.stale && (
              <div style={s.stale}>
                <span>{t("stale")}</span>
                <Button kind="secondary" size="sm" onClick={start}>
                  {t("staleAction")}
                </Button>
              </div>
            )}
            <div style={s.columns}>
              <div style={s.column}>
                {intent}
                <RiskAreas risks={brief.risks.risks} onOpen={open} />
              </div>
              <div style={s.column}>{blast}</div>
            </div>
            <ReviewFocus items={brief.review_focus} repoId={repoId} number={number} onOpen={open} />
            <MissingNote missing={brief.missing_inputs} />
          </>
        ) : (
          <>
            {top}
            {/* Without a stored brief the live panels stay visible. */}
            {!brief && !query.isLoading && (
              <>
                {intent}
                {blast}
              </>
            )}
          </>
        )}
      </div>

      <div role="status" style={s.navRegion}>
        {refused > 0 && (
          <div style={s.navMessage}>
            <Icon.AlertTriangle size={14} style={s.navIcon} />
            {t("notInDiff")}
          </div>
        )}
      </div>
    </section>
  );
}

function ErrorBanner({ errorKey, children }: { errorKey: BriefErrorKey; children?: React.ReactNode }) {
  const t = useTranslations("brief");
  return (
    <div role="alert" style={s.banner}>
      <span>
        {errorKey === "errors.missingKey"
          ? t.rich(errorKey, {
              link: (chunks) => (
                <Link href="/settings/models" style={s.bannerLink}>
                  {chunks}
                </Link>
              ),
            })
          : t(errorKey)}
      </span>
      {children}
    </div>
  );
}
