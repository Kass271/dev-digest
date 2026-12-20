"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button, Skeleton } from "@devdigest/ui";
import { DiffViewer, type DiffAnnotation, type DiffCommentApi, type DiffTarget } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, usePrReviews, useFindingAction } from "@/lib/hooks/reviews";
import { useSmartDiff } from "@/lib/hooks/smart-diff";
import { notify } from "@/lib/toast";
import type { PrFile } from "@devdigest/shared";
import { SEV_COLOR, SEV_COLOR_FALLBACK } from "../../constants";
import { FindingCard } from "../FindingCard";
import { DIFF_ORDER, type DiffOrder } from "./constants";
import { latestReview } from "../../helpers";
import { diffTotals, groupFilesByRole, sortBySeverity } from "./helpers";
import { OrderToggle } from "./_components/OrderToggle";
import { RoleGroupHeader } from "./_components/RoleGroupHeader";
import { SplitBanner } from "./_components/SplitBanner";
import { s } from "./styles";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  repoFullName?: string | null;
  headSha?: string | null;
  /** File / line from the URL to open, mark and scroll to. */
  target?: DiffTarget;
}

export function DiffTab({ prId, filesCount, files, canComment, repoFullName, headSha, target }: DiffTabProps) {
  const t = useTranslations("prReview.smartDiff");
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const smart = useSmartDiff(prId);
  const { data: reviews } = usePrReviews(prId);
  const action = useFindingAction();
  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);
  const [order, setOrder] = React.useState<DiffOrder>(DIFF_ORDER.smart);

  const commentCount = comments?.length ?? 0;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Couldn't post the comment to GitHub.");
        throw err;
      }
    },
  };

  // Findings of the latest review, most severe first (first annotation covering a line wins the bar).
  const annotations = React.useMemo<DiffAnnotation[]>(
    () =>
      sortBySeverity(latestReview(reviews)?.findings ?? []).map((f) => ({
        id: f.id,
        path: f.file,
        startLine: f.start_line,
        endLine: f.end_line,
        color: f.dismissed_at ? null : (SEV_COLOR[f.severity] ?? SEV_COLOR_FALLBACK),
        label: f.title,
        render: () => (
          <FindingCard
            f={f}
            defaultExpanded
            pending={action.isPending}
            repoFullName={repoFullName}
            headSha={headSha}
            onAction={(act) => prId && action.mutate({ findingId: f.id, action: act, prId })}
          />
        ),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `action.mutate` is stable; isPending drives the cards
    [reviews, action.isPending, repoFullName, headSha, prId],
  );

  // A failed smart-diff request falls back to the original order, and the toggle shows that.
  const effectiveOrder = smart.isError ? DIFF_ORDER.original : order;
  const smartData = effectiveOrder === DIFF_ORDER.smart ? smart.data : undefined;
  const { groups, unmatched } = React.useMemo(() => groupFilesByRole(files, smartData), [files, smartData]);
  const totals = diffTotals(files);
  const waiting = effectiveOrder === DIFF_ORDER.smart && smart.isLoading;

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          commentCount > 0 ? (
            <Button
              kind="ghost"
              size="sm"
              icon={showComments ? "EyeOff" : "Eye"}
              onClick={() => setShowComments((v) => !v)}
            >
              {t(showComments ? "hideComments" : "showComments", { count: commentCount })}
            </Button>
          ) : undefined
        }
      >
        {t("title", { count: filesCount })}
      </SectionLabel>
      <div style={s.toolbar}>
        <span style={s.summary}>{t("filesSummary", { count: files.length, ...totals })}</span>
        <OrderToggle value={effectiveOrder} onChange={setOrder} />
      </div>
      {smartData && <SplitBanner suggestion={smartData.split_suggestion} />}
      {waiting ? (
        <div style={s.skeletons}>
          <Skeleton height={40} />
          <Skeleton height={40} />
        </div>
      ) : smartData ? (
        <div style={s.groups}>
          {groups.map((g) => (
            <div key={g.role}>
              <RoleGroupHeader role={g.role} count={g.files.length} />
              <DiffViewer files={g.files} commenting={commenting} annotations={annotations} target={target} />
            </div>
          ))}
          {unmatched.length > 0 && (
            <div>
              <DiffViewer files={unmatched} commenting={commenting} annotations={annotations} target={target} />
            </div>
          )}
        </div>
      ) : (
        <DiffViewer files={files} commenting={commenting} annotations={annotations} target={target} />
      )}
    </section>
  );
}
