"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, SectionLabel } from "@devdigest/ui";
import type { ReviewFocusItem } from "@devdigest/shared";
import { briefDeepLink } from "@/lib/brief";
import { s } from "./styles";

/** "Read these first": deep links into Files changed, in the stored order. */
export function ReviewFocus({
  items,
  repoId,
  number,
  onOpen,
}: {
  items: ReviewFocusItem[];
  repoId: string;
  number: number | string;
  onOpen: (file: string, line?: number) => void;
}) {
  const t = useTranslations("brief");
  const id = React.useId();

  const activate = (e: React.MouseEvent, item: ReviewFocusItem) => {
    // Modified clicks keep the browser behaviour (open in a new tab).
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen(item.file, item.line);
  };

  return (
    <section style={s.card}>
      <SectionLabel icon="ListChecks">
        {t("block.focus")} <Badge>{items.length}</Badge>
      </SectionLabel>
      {items.length === 0 ? (
        <p style={s.empty}>{t("noFocus")}</p>
      ) : (
        <ol style={s.list}>
          {items.map((item, i) => (
            <li key={i}>
              <a
                href={briefDeepLink(repoId, number, item.file, item.line)}
                style={s.link}
                aria-label={t("openInDiff", { file: item.file, line: String(item.line) })}
                aria-describedby={`${id}-${i}`}
                onClick={(e) => activate(e, item)}
              >
                <span aria-hidden="true" style={s.marker}>
                  ▸
                </span>
                <span className="mono" style={s.location}>
                  {item.file}:{item.line}
                </span>
                <span id={`${id}-${i}`} style={s.reason}>
                  — {item.reason}
                </span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
