"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { IntentPanel } from "../IntentPanel";
import { BlastRadiusPanel } from "../BlastRadiusPanel";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string;
  prBody: string | null | undefined;
  /** "owner/repo" for github.com caller links; null until the repo is loaded. */
  repoFullName: string | null;
  headSha: string | null | undefined;
}

export function OverviewTab({ prId, prBody, repoFullName, headSha }: OverviewTabProps) {
  const t = useTranslations("prReview");
  return (
    <>
      <IntentPanel prId={prId} />
      <BlastRadiusPanel prId={prId} repoFullName={repoFullName} headSha={headSha} />
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
