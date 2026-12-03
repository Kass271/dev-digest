/* SeverityFilter — per-run "N CRITICAL · N WARNING · N SUGGESTION" counters
   (design RunFindings: non-zero severities only, severity colour + icon).
   Each counter is a toggle button (aria-pressed) that filters the run's list;
   pressing the active one again, or "Show all", clears the filter. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { Severity } from "@devdigest/shared";
import type { SeverityCounts } from "../../helpers";
import { SEVERITY_ORDER } from "./constants";
import { s } from "./styles";

export function SeverityFilter({
  counts,
  active,
  onChange,
}: {
  counts: SeverityCounts;
  active: Severity | null;
  onChange: (severity: Severity | null) => void;
}) {
  const t = useTranslations("prReview.panel.severityFilter");
  const present = SEVERITY_ORDER.filter((sv) => counts[sv] > 0);
  if (present.length === 0) return null;
  return (
    <div role="group" aria-label={t("groupLabel")} style={s.group}>
      {present.map((sv, i) => {
        const meta = SEV[sv];
        const I = Icon[meta.icon];
        const pressed = active === sv;
        return (
          <React.Fragment key={sv}>
            {i > 0 && (
              <span aria-hidden style={s.sep}>
                ·
              </span>
            )}
            <button
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(pressed ? null : sv)}
              style={s.counter(meta.c, meta.bg, pressed)}
            >
              <I size={12.5} aria-hidden />
              {t(sv, { count: counts[sv] })}
            </button>
          </React.Fragment>
        );
      })}
      {active && (
        <button type="button" onClick={() => onChange(null)} style={s.showAll}>
          {t("showAll")}
        </button>
      )}
    </div>
  );
}
