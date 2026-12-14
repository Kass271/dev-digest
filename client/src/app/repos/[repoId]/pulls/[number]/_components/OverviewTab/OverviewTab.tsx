"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import type { ReviewRecord } from "@devdigest/shared";
import { PrBrief } from "../PrBrief";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string;
  repoId: string;
  number: number | string;
  diffPaths: string[];
  reviews: ReviewRecord[] | undefined;
  onNavigate: (file: string, line?: number) => void;
  prBody: string | null | undefined;
  /** "owner/repo" for github.com caller links; null until the repo is loaded. */
  repoFullName: string | null;
  headSha: string | null | undefined;
}

export function OverviewTab({ prBody, ...brief }: OverviewTabProps) {
  const t = useTranslations("prReview");
  return (
    <>
      <PrBrief {...brief} />
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
