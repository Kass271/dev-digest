/* FindingsCell — PR list "Findings" column. Ported from the design's
   FindingsCell + FindingsTooltip: per-severity counts of the LATEST review
   (non-zero only, dotted underline); hover OR keyboard focus shows a tooltip
   listing the server-sent previews (`latest_findings`, capped server-side). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV, SeverityBadge, CategoryTag, type Category } from "@devdigest/ui";
import type { PrFindingCounts, PrFindingPreview } from "@devdigest/shared";
import { FINDING_SEVERITIES } from "../../constants";
import { s } from "./styles";

/** Tooltip height budget (px) used to flip it above the trigger near the viewport bottom. */
const TOOLTIP_FLIP_SPACE = 340;
/** Grace period so the pointer can travel from the trigger into the tooltip. */
const HIDE_DELAY_MS = 120;

type Pos = { left: number; top?: number; bottom?: number };

export function FindingsCell({
  findings,
  previews,
}: {
  findings?: PrFindingCounts | null;
  previews?: PrFindingPreview[] | null;
}) {
  const t = useTranslations("prReview.list.findings");
  const tooltipId = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = React.useState<Pos | null>(null);

  React.useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);

  const counts = FINDING_SEVERITIES.map((sv) => [sv, findings?.[sv] ?? 0] as const).filter(
    ([, n]) => n > 0,
  );
  if (counts.length === 0) return <span style={s.none}>—</span>;

  const items = previews ?? [];
  const total = counts.reduce((sum, [, n]) => sum + n, 0);
  const more = Math.max(0, total - items.length);

  const show = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    // position: fixed so the table card's `overflow: hidden` can't clip it.
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return setPos({ left: 0, top: 0 });
    const flipUp = window.innerHeight - r.bottom < TOOLTIP_FLIP_SPACE && r.top > TOOLTIP_FLIP_SPACE;
    setPos(
      flipUp
        ? { left: r.left, bottom: window.innerHeight - r.top + 6 }
        : { left: r.left, top: r.bottom + 6 },
    );
  };
  const hideSoon = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setPos(null), HIDE_DELAY_MS);
  };
  const hideNow = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setPos(null);
  };

  const summary = counts.map(([sv, n]) => t(`count.${sv}`, { count: n })).join(", ");

  return (
    <span
      style={s.wrap}
      onMouseEnter={show}
      onMouseLeave={hideSoon}
      // The PR row navigates on click — keep clicks on the counts/tooltip local.
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        style={s.trigger}
        aria-label={t("ariaLabel", { summary })}
        aria-describedby={pos ? tooltipId : undefined}
        onFocus={show}
        onBlur={hideNow}
        // Click only OPENS: a mouse click arrives after mouseenter already opened
        // it, so toggling here would close it immediately. Escape / blur / leave close.
        onClick={show}
        onKeyDown={(e) => {
          if (e.key === "Escape") hideNow();
        }}
      >
        {counts.map(([sv, n]) => {
          const meta = SEV[sv];
          const I = Icon[meta.icon];
          return (
            <span key={sv} style={s.count(meta.c)}>
              <I size={12} aria-hidden />
              <span className="tnum">{n}</span>
            </span>
          );
        })}
      </button>
      {pos && (
        <div id={tooltipId} role="tooltip" style={s.tooltip(pos)}>
          <div style={s.tooltipTitle}>
            <Icon.AlertOctagon size={12} aria-hidden />
            {t("tooltipTitle", { count: total })}
          </div>
          <div style={s.tooltipList}>
            {items.map((f, i) => (
              <div key={`${f.file}:${f.start_line}:${i}`} style={s.item(i < items.length - 1)}>
                <div style={s.itemHead}>
                  <SeverityBadge severity={f.severity} compact />
                  <span style={s.itemTitle}>{f.title}</span>
                  {f.category && <CategoryTag category={f.category as Category} />}
                </div>
                <div className="mono" style={s.itemLoc}>
                  {f.file}:{f.start_line}
                </div>
              </div>
            ))}
            {more > 0 && <div style={s.more}>{t("more", { count: more })}</div>}
          </div>
        </div>
      )}
    </span>
  );
}
