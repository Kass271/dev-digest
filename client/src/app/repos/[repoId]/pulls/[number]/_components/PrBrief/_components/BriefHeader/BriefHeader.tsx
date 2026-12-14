"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { IconBtn } from "@devdigest/ui";
import { VerdictBanner } from "../../../VerdictBanner";
import type { HeaderReview } from "../../helpers";
import { s } from "./styles";

/** The summary with the regenerate button; framed by the latest verdict when there is one. */
export function BriefHeader({
  summary,
  review,
  onRegenerate,
}: {
  summary: string;
  review: HeaderReview | null;
  onRegenerate: () => void;
}) {
  const t = useTranslations("brief");
  const regenerate = <IconBtn icon="RefreshCw" label={t("regenerate")} onClick={onRegenerate} />;

  if (review) return <VerdictBanner {...review} summary={summary} action={regenerate} />;

  return (
    <div style={s.card}>
      <p style={s.summary}>{summary}</p>
      {regenerate}
    </div>
  );
}
