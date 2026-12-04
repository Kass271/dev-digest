/* CostBreakdownModal — opened from the PR list Cost cell. Lists every agent run
   of the PR with its cost and the total of the SUCCESSFUL runs (helpers.ts).
   Not in the design (user request, client/Specs/run-cost.md §3). Reuses the
   existing GET /pulls/:id/runs via usePrRuns — no new endpoint. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Skeleton } from "@devdigest/ui";
import type { PrMeta } from "@/lib/types";
import { usePrRuns } from "@/lib/hooks/reviews";
import { CostBadge } from "@/components/cost-badge";
import { summarizeRunCosts, kTokens } from "./helpers";
import { s } from "./styles";

export function CostBreakdownModal({ pr, onClose }: { pr: PrMeta; onClose: () => void }) {
  const t = useTranslations("prReview");
  const { data: runs, isLoading, isError } = usePrRuns(pr.id);

  const list = runs ?? [];
  const sum = summarizeRunCosts(list);

  return (
    <Modal
      width={640}
      title={t("cost.modal.title", { number: pr.number })}
      subtitle={pr.title}
      onClose={onClose}
      footer={
        list.length > 0 ? (
          <div style={s.footer}>
            <span>
              {t("cost.modal.total")} <CostBadge usd={sum.total} label={t("cost.modal.total")} />{" "}
              <span style={s.muted}>
                {t("cost.modal.runsCount", { count: sum.doneCount })}
                {sum.unknownCount > 0 ? ` · ${t("cost.modal.unknownCount", { count: sum.unknownCount })}` : ""}
              </span>
            </span>
            {sum.excludedCount > 0 && (
              <span style={s.muted}>{t("cost.modal.excludedCount", { count: sum.excludedCount })}</span>
            )}
          </div>
        ) : undefined
      }
    >
      {isLoading ? (
        <div style={s.loading}>
          <Skeleton height={22} />
          <Skeleton height={22} />
        </div>
      ) : isError ? (
        <div role="alert" style={s.error}>
          {t("cost.modal.error")}
        </div>
      ) : list.length === 0 ? (
        <div style={s.empty}>{t("cost.modal.empty")}</div>
      ) : (
        <table style={s.table}>
          <thead>
            <tr style={s.row}>
              <th style={s.head}>{t("cost.modal.agent")}</th>
              <th style={s.head}>{t("cost.modal.model")}</th>
              <th style={s.head}>{t("cost.modal.ranAt")}</th>
              <th style={s.head}>{t("cost.modal.tokens")}</th>
              <th style={{ ...s.head, ...s.headRight }}>{t("cost.modal.cost")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.run_id} style={s.row}>
                <td style={s.cell}>{r.agent_name ?? "—"}</td>
                <td className="mono" style={s.secondaryCell}>
                  {r.model ?? "—"}
                </td>
                <td style={s.mutedCell}>{r.ran_at ? new Date(r.ran_at).toLocaleTimeString() : "—"}</td>
                <td className="mono tnum" style={s.secondaryCell}>
                  {kTokens(r.tokens_in)}→{kTokens(r.tokens_out)}
                </td>
                <td style={s.costCell}>
                  <CostBadge usd={r.cost_usd} label={t("cost.badgeLabel")} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
