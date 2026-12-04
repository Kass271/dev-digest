/* PRRow — one clickable row in the PR list table. Ported from screen_dashboard.jsx. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon, Avatar, Badge, CircularScore } from "@devdigest/ui";
import type { PrMeta } from "@/lib/types";
import { SIZE_COLOR, STATUS_META } from "../../constants";
import { relativeTime, sizeOf } from "../../helpers";
import { s } from "../../styles";
import { CostBadge } from "@/components/cost-badge";
import { CostBreakdownModal } from "../CostBreakdownModal";
import { FindingsCell } from "../FindingsCell";

export function PRRow({ pr, repoId }: { pr: PrMeta; repoId: string }) {
  const t = useTranslations("prReview");
  const router = useRouter();
  const [h, setH] = React.useState(false);
  const [costOpen, setCostOpen] = React.useState(false);
  const st = STATUS_META[pr.status] ?? STATUS_META.needs_review!;
  const { size, lines } = sizeOf(pr);
  const reviewed = pr.score != null; // null score ⇒ PR has never been reviewed
  // Cost cell = TOTAL of all successful runs; runs with an unknown cost aren't in it.
  const unknownRuns = pr.cost_unknown_runs ?? 0;
  const costLabel =
    unknownRuns > 0
      ? t("cost.totalLabelWithUnknown", { count: unknownRuns })
      : t("cost.totalLabel");
  // The breakdown is reachable whenever the PR has successful runs, also when all
  // of their costs are unknown (cost_usd null): only a never-run PR has nothing to show.
  const hasRuns = pr.cost_usd != null || unknownRuns > 0;
  return (
    <>
    <div
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      onClick={() => router.push(`/repos/${repoId}/pulls/${pr.number}`)}
      style={s.row(h)}
    >
      <div style={s.rowTitleCell}>
        <Icon.GitPullRequest size={15} style={s.rowIcon(st.c)} />
        <div style={s.rowTitleWrap}>
          <div style={s.rowTitle(h)}>{pr.title}</div>
          <span className="mono" style={s.rowNumber}>
            #{pr.number}
          </span>
        </div>
      </div>
      <div style={s.authorCell}>
        <Avatar name={pr.author} size={18} />
        {pr.author}
      </div>
      <div>
        <Badge
          color={SIZE_COLOR[size]}
          bg="transparent"
          style={s.sizeBadgeBorder(SIZE_COLOR[size]!)}
        >
          {size} · {lines}
        </Badge>
      </div>
      <div style={s.scoreCell}>
        {reviewed ? (
          <CircularScore score={pr.score!} size={34} stroke={3} />
        ) : (
          <span style={s.muted}>—</span>
        )}
      </div>
      <div>
        <FindingsCell findings={pr.findings} previews={pr.latest_findings} />
      </div>
      <div>
        <Badge dot color={st.c} bg="transparent">
          {t(`list.status.${st.labelKey}`)}
        </Badge>
      </div>
      <div>
        <CostBadge
          usd={pr.cost_usd}
          label={costLabel}
          onClick={
            hasRuns
              ? (e) => {
                  e.stopPropagation(); // don't open the PR — open the cost breakdown
                  setCostOpen(true);
                }
              : undefined
          }
        />
      </div>
      <div style={s.updatedCell}>{relativeTime(pr.updated_at)}</div>
    </div>
    {costOpen && <CostBreakdownModal pr={pr} onClose={() => setCostOpen(false)} />}
    </>
  );
}
