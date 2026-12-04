/* VersionDiff — read-only modal: line diff of vN against the current body. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Modal } from "@devdigest/ui";
import { diffLines, diffStats } from "./helpers";
import { s } from "./styles";

const SIGN = { same: " ", add: "+", del: "-" } as const;

export function VersionDiff({
  fromVersion,
  fromBody,
  toVersion,
  toBody,
  onClose,
}: {
  fromVersion: number;
  fromBody: string;
  toVersion: number;
  toBody: string;
  onClose: () => void;
}) {
  const t = useTranslations("skills");
  const lines = React.useMemo(() => diffLines(fromBody, toBody), [fromBody, toBody]);
  const { added, removed } = diffStats(lines);
  return (
    <Modal
      width={820}
      title={t("diff.title", { from: fromVersion, to: toVersion })}
      subtitle={t("diff.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Badge color="var(--ok)" bg="var(--ok-bg)">
            {t("diff.added", { count: added })}
          </Badge>
          <Badge color="var(--crit)" bg="var(--crit-bg)">
            {t("diff.removed", { count: removed })}
          </Badge>
          <Button kind="secondary" onClick={onClose} style={s.close}>
            {t("diff.close")}
          </Button>
        </div>
      }
    >
      {added + removed === 0 ? (
        <p style={s.identical}>{t("diff.identical")}</p>
      ) : (
        <div className="mono" style={s.body} data-testid="version-diff">
          {lines.map((l, i) => (
            <div key={i} data-kind={l.kind} style={s.line(l.kind)}>
              <span style={s.sign}>{SIGN[l.kind]}</span>
              <span style={s.text}>{l.text || " "}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
