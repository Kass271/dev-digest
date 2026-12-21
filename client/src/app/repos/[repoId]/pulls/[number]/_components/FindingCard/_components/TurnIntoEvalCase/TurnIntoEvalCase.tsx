/* TurnIntoEvalCase — the "Turn into eval case" action of a FindingCard.
   Owns the draft request and the Case Editor modal; FindingCard stays
   presentational. The editor is portaled to <body>: a triaged card is dimmed
   (opacity 0.6), and a modal rendered inside it would inherit that opacity. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalCaseDraft, FindingRecord } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useEvalCaseDraft } from "@/lib/hooks/evals";
import { EvalCaseEditor } from "@/components/eval-case-editor";

export function TurnIntoEvalCase({ f }: { f: FindingRecord }) {
  const t = useTranslations("prReview");
  const draftReq = useEvalCaseDraft();
  const [draft, setDraft] = React.useState<EvalCaseDraft | null>(null);
  const [errorKey, setErrorKey] = React.useState<"evalCaseAgentMissing" | "evalCaseError" | null>(null);
  const triaged = !!f.accepted_at || !!f.dismissed_at;
  const hintId = `eval-hint-${f.id}`;

  const open = async () => {
    setErrorKey(null);
    try {
      setDraft(await draftReq.mutateAsync(f.id));
    } catch (e) {
      setErrorKey(e instanceof ApiError && e.code === "agent_missing" ? "evalCaseAgentMissing" : "evalCaseError");
    }
  };

  return (
    <>
      <Button
        kind="ghost"
        size="sm"
        icon="FlaskConical"
        disabled={!triaged || draftReq.isPending}
        aria-describedby={triaged ? undefined : hintId}
        onClick={open}
      >
        {draftReq.isPending ? t("finding.evalCaseLoading") : t("finding.turnIntoEvalCase")}
      </Button>
      {!triaged && (
        <span id={hintId} style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {t("finding.evalCaseHint")}
        </span>
      )}
      {errorKey && (
        <span role="alert" style={{ fontSize: 12, color: "var(--crit)" }}>
          {t(`finding.${errorKey}`)}
        </span>
      )}
      {draft &&
        createPortal(
          <EvalCaseEditor agentId={draft.owner_id} draft={draft} onClose={() => setDraft(null)} />,
          document.body,
        )}
    </>
  );
}
