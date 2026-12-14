/* DiffViewer — basic GitHub-style unified diff viewer. Renders real PrFile.patch
   (unified-diff text from the F1 API) as a list of collapsible FileCards.
   Optional inline comments (Files changed tab): hover a line → "+" → comment,
   posted live to GitHub; existing GitHub review comments render inline. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PrFile } from "@/lib/types";
import { type DiffCommentApi } from "../comments";
import type { DiffAnnotation } from "../annotations";
import { s } from "../styles";
import { FileCard, type DiffTarget } from "../FileCard";

export function DiffViewer({
  files,
  commenting,
  annotations,
  target,
}: {
  files: PrFile[];
  commenting?: DiffCommentApi;
  /** Optional per-line annotations (bar + rendered slot under the line). */
  annotations?: DiffAnnotation[];
  /** File / line to open, mark and scroll to. An unknown path targets nothing. */
  target?: DiffTarget;
}) {
  const t = useTranslations("shell");
  if (!files || files.length === 0) {
    return <div style={s.empty}>{t("diffViewer.noChangedFiles")}</div>;
  }
  return (
    <div style={s.list}>
      {files.map((f, i) => (
        <FileCard key={i} file={f} commenting={commenting} annotations={annotations} target={target} />
      ))}
    </div>
  );
}
