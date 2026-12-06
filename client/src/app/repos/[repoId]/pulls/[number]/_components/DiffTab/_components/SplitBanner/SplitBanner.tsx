"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { SmartDiff } from "@devdigest/shared";
import { SPLIT_PREVIEW_FILES } from "../../constants";
import { s } from "./styles";

/** Read-only hint that the PR is large; renders nothing unless `too_big`. */
export function SplitBanner({ suggestion }: { suggestion: SmartDiff["split_suggestion"] }) {
  const t = useTranslations("prReview.smartDiff");
  if (!suggestion.too_big) return null;
  return (
    <div role="note" style={s.wrap}>
      <div style={s.title}>{t("largeTitle", { lines: suggestion.total_lines })}</div>
      <div style={s.body}>{t("largeBody")}</div>
      {suggestion.proposed_splits.length > 0 && (
        <ul style={s.list}>
          {suggestion.proposed_splits.map((p) => {
            const shown = p.files.slice(0, SPLIT_PREVIEW_FILES);
            const hidden = p.files.length - shown.length;
            return (
              <li key={p.name} title={p.files.join("\n")}>
                <strong>{p.name}</strong> · {t("filesCount", { count: p.files.length })} ·{" "}
                <span className="mono">{shown.join(", ")}</span>
                {hidden > 0 && <> {t("splitMore", { count: hidden })}</>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
