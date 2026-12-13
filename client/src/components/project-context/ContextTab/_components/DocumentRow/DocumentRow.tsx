/* DocumentRow — one attachable document. `doc` is null when an attached
   path no longer exists in the repository. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox } from "@devdigest/ui";
import type { ProjectDocument } from "@devdigest/shared";
import { estimateDocTokens, fmt } from "@/lib/project-context";
import { s } from "./styles";

export function DocumentRow({
  path,
  doc,
  attached,
  onToggle,
  onPreview,
}: {
  path: string;
  doc: ProjectDocument | null;
  attached: boolean;
  onToggle: () => void;
  onPreview: () => void;
}) {
  const t = useTranslations("context");
  return (
    <li style={s.row(attached)}>
      <Checkbox checked={attached} ariaLabel={path} onChange={onToggle} />
      <span className="mono" style={s.path}>
        {path}
      </span>
      {!doc && (
        <Badge color="var(--warn)" bg="var(--bg-hover)">
          {t("missing")}
        </Badge>
      )}
      {doc?.source && <span style={s.meta}>{t(`source.${doc.source}`)}</span>}
      {doc && doc.chars != null && (
        <span style={s.meta}>{t("docTokens", { tokens: fmt(estimateDocTokens(doc.chars)) })}</span>
      )}
      {doc && doc.chars == null && <Badge color="var(--warn)">{t("tooLarge")}</Badge>}
      {doc && (
        <Button kind="tertiary" size="sm" aria-label={`${t("tab.preview")} ${path}`} onClick={onPreview}>
          {t("tab.preview")}
        </Button>
      )}
    </li>
  );
}
