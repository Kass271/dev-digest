/* PreviewDrawer — read-only view of one document; Attach changes only the draft. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Drawer, Skeleton } from "@devdigest/ui";
import type { ProjectDocument } from "@devdigest/shared";
import { useProjectDocument } from "@/lib/hooks/project-context";
import { estimateDocTokens, fmt } from "@/lib/project-context";
import { DocText } from "../DocText";
import { errorMessage } from "../helpers";

export function PreviewDrawer({
  repoId,
  doc,
  attached,
  onToggle,
  onClose,
}: {
  repoId: string;
  doc: ProjectDocument;
  attached: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("context");
  const content = useProjectDocument(repoId, doc.path);
  const error = content.isError ? errorMessage(content.error, "loadError") : null;
  const meta = [
    doc.source ? t(`source.${doc.source}`) : null,
    doc.chars != null ? t("docTokens", { tokens: fmt(estimateDocTokens(doc.chars)) }) : t("tooLarge"),
    t("usedBy", { count: doc.used_by_agents }),
  ].filter((m): m is string => m != null);

  return (
    <Drawer
      title={<span className="mono">{doc.path}</span>}
      subtitle={
        <span style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {meta.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </span>
      }
      onClose={onClose}
      footer={
        // autoFocus moves keyboard users into the drawer.
        <Button autoFocus kind={attached ? "secondary" : "primary"} aria-pressed={attached} onClick={onToggle}>
          {attached ? t("drawer.attached") : t("drawer.attach")}
        </Button>
      }
    >
      {content.isLoading && <Skeleton height={200} />}
      {error && <p role="alert">{t(error.key, error.values)}</p>}
      {content.data && <DocText text={content.data.text} />}
    </Drawer>
  );
}
