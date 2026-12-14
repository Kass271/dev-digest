/* ContextFooter — size budget, limit warnings, Save / Cancel and the save error
   of the Context tab. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { PROJECT_CONTEXT_LIMITS, fmt } from "@/lib/project-context";
import { errorMessage } from "../../../helpers";
import type { useContextSelection } from "../../useContextSelection";
import { s } from "../../styles";

type Selection = ReturnType<typeof useContextSelection>;

export function ContextFooter({
  mode,
  shown,
  unreadable,
  over,
  agentOver,
  dirty,
  saving,
  canSave,
  saveError,
  onSave,
  onCancel,
}: Pick<Selection, "shown" | "over" | "agentOver" | "dirty" | "saving" | "canSave" | "saveError"> & {
  mode: "agent" | "skill";
  /** A selected document is too large to read. */
  unreadable: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("context");
  const max = fmt(PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL);
  const error = saveError ? errorMessage(saveError, "errors.generic") : null;

  return (
    <>
      <div style={s.footer} data-testid="context-budget">
        <span>{t("tab.total", { tokens: fmt(shown.tokens), chars: fmt(shown.chars), max })}</span>
        {mode === "agent" && (
          <>
            <span>{t("tab.perCallNote")}</span>
            <span>{t("tab.untrustedNote")}</span>
          </>
        )}
      </div>
      {(over || agentOver) && (
        <div role="alert" style={s.warn}>
          {shown.chars > PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL && <p>{t("tab.overLimit", { max })}</p>}
          {unreadable && <p>{t("tab.tooLargeWarning")}</p>}
          {agentOver && (
            <p>
              {t("errors.overBudget", {
                agent_name: agentOver.name,
                chars: fmt(agentOver.chars),
                limit: max,
              })}
            </p>
          )}
        </div>
      )}

      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={onSave} disabled={!canSave}>
          {saving ? t("tab.saving") : t("tab.save")}
        </Button>
        <Button kind="ghost" onClick={onCancel} disabled={!dirty || saving}>
          {t("tab.cancel")}
        </Button>
      </div>
      {error && (
        <p role="alert" style={s.warn}>
          {t(error.key, error.values)}
        </p>
      )}
    </>
  );
}
