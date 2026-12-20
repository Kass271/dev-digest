"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { IconBtn } from "@devdigest/ui";
import { s as shared } from "../../styles";
import { useCopyFeedback } from "../../useCopyFeedback";
import { s } from "./styles";

/** How to run: numbered commands, each copied to the clipboard verbatim. */
export function RunSteps({ steps }: { steps: string[] }) {
  const t = useTranslations("onboarding");
  const { copiedKey, copy } = useCopyFeedback();
  if (steps.length === 0) return <p style={shared.hint}>{t("empty.how_to_run")}</p>;

  return (
    <ol style={shared.list}>
      {steps.map((step, i) => (
        <li key={i} style={s.row}>
          <span className="tnum" style={s.number}>
            {i + 1}
          </span>
          <code className="mono" style={s.code}>
            {step}
          </code>
          <span aria-live="polite" style={shared.hint}>
            {copiedKey === i ? t("actions.copied") : null}
          </span>
          <IconBtn icon="Copy" size={26} label={t("actions.copyStep", { n: i + 1 })} onClick={() => void copy(i, step)} />
        </li>
      ))}
    </ol>
  );
}
