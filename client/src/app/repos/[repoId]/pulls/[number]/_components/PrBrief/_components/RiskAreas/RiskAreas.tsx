"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SectionLabel } from "@devdigest/ui";
import type { Risk } from "@devdigest/shared";
import { SEVERITY_COLOR, parseFileRef, riskKindIcon } from "@/lib/brief";
import { s } from "./styles";

/** Risk chips: the chip opens the first file ref, the chevron shows why. */
export function RiskAreas({
  risks,
  onOpen,
}: {
  risks: Risk[];
  onOpen: (file: string, line?: number) => void;
}) {
  const t = useTranslations("brief");
  const [expanded, setExpanded] = React.useState<number | null>(null);
  const openRef = (ref: string) => {
    const { file, line } = parseFileRef(ref);
    onOpen(file, line);
  };

  return (
    <section>
      <SectionLabel icon="AlertTriangle">{t("block.risks")}</SectionLabel>
      {risks.length === 0 ? (
        <p style={s.empty}>{t("noRisks")}</p>
      ) : (
        <ul style={s.list}>
          {risks.map((risk, i) => {
            const KindIcon = Icon[riskKindIcon(risk.kind)];
            const color = SEVERITY_COLOR[risk.severity];
            const open = expanded === i;
            const first = risk.file_refs[0];
            return (
              <li key={i} style={s.item}>
                <div style={s.chip(open ? color : "var(--border)")}>
                  <button type="button" style={s.main} onClick={() => first && openRef(first)}>
                    <span style={s.title}>
                      <KindIcon size={13} style={{ color, flexShrink: 0 }} />
                      {risk.title}
                    </span>
                    <span className="mono" style={s.ref}>
                      {first}
                    </span>
                  </button>
                  <button
                    type="button"
                    style={s.toggle}
                    aria-label={t("whyRisk", { title: risk.title })}
                    title={t("whyRisk", { title: risk.title })}
                    aria-expanded={open}
                    onClick={() => setExpanded(open ? null : i)}
                  >
                    <Icon.ChevronDown size={14} style={s.chevron(open)} />
                  </button>
                </div>
                {open && (
                  <div style={s.detail}>
                    <p style={s.explanation}>{risk.explanation}</p>
                    <div style={s.refs}>
                      {[...new Set(risk.file_refs)].map((ref) => (
                        <button key={ref} type="button" className="mono" style={s.refLink} onClick={() => openRef(ref)}>
                          {ref}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
