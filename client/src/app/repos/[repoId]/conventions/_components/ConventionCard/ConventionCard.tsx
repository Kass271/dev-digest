/* ConventionCard — one extracted convention candidate: the rule (italic),
   its evidence (path + snippet), a confidence bar and the actions
   Accept as Skill / Edit first (inline rule edit → PATCH) / Reject (DELETE). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, ProgressBar, Textarea } from "@devdigest/ui";
import type { ConventionAcceptResult, ConventionCandidate } from "@devdigest/shared";
import {
  useAcceptConvention,
  useRejectConvention,
  useUpdateConvention,
} from "@/lib/hooks/conventions";
import { HIGH_CONFIDENCE } from "./constants";
import { s } from "./styles";

export function ConventionCard({ candidate, repoId }: { candidate: ConventionCandidate; repoId: string }) {
  const t = useTranslations("conventions");
  const accept = useAcceptConvention(repoId);
  const update = useUpdateConvention(repoId);
  const reject = useRejectConvention(repoId);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(candidate.rule);
  const [acceptedAs, setAcceptedAs] = React.useState<ConventionAcceptResult | null>(null);

  const pct = Math.round(candidate.confidence * 100);
  const busy = accept.isPending || update.isPending || reject.isPending;
  const trimmed = draft.trim();

  const startEdit = () => {
    setDraft(candidate.rule);
    setEditing(true);
  };
  const save = () =>
    update.mutate({ id: candidate.id, rule: trimmed }, { onSuccess: () => setEditing(false) });
  const onAccept = () => accept.mutate(candidate.id, { onSuccess: setAcceptedAs });

  return (
    <div style={s.card} data-testid={`convention-${candidate.id}`}>
      <div style={s.row}>
        <div style={s.main}>
          {editing ? (
            <>
              <Textarea value={draft} onChange={setDraft} rows={3} ariaLabel={t("card.ruleLabel")} />
              <div style={s.editActions}>
                <Button kind="primary" size="sm" onClick={save} disabled={!trimmed || update.isPending}>
                  {update.isPending ? t("card.saving") : t("card.save")}
                </Button>
                <Button kind="ghost" size="sm" onClick={() => setEditing(false)} disabled={update.isPending}>
                  {t("card.cancel")}
                </Button>
              </div>
            </>
          ) : (
            <div style={s.rule}>{candidate.rule}</div>
          )}
          <div style={s.evidence}>
            <div style={s.evidenceHead}>
              <span className="mono">{candidate.evidence_path}</span>
            </div>
            <pre className="mono" style={s.snippet}>
              {candidate.evidence_snippet}
            </pre>
          </div>
          <div style={s.confidenceRow}>
            <span style={s.confidenceLabel}>{t("card.confidence")}</span>
            <div style={s.bar}>
              <ProgressBar
                value={pct}
                height={5}
                color={candidate.confidence >= HIGH_CONFIDENCE ? "var(--ok)" : "var(--warn)"}
              />
            </div>
            <span className="mono tnum" style={s.pct}>
              {pct}%
            </span>
          </div>
        </div>
        <div style={s.actions}>
          {candidate.accepted ? (
            <>
              <Badge color="var(--ok)" bg="var(--ok-bg)" icon="Check">
                {t("card.accepted")}
              </Badge>
              {acceptedAs && (
                <>
                  <span style={s.acceptedNote}>
                    {t("card.acceptedAs", { name: acceptedAs.skill_name, version: acceptedAs.skill_version })}
                  </span>
                  <Link href={`/skills/${acceptedAs.skill_id}?tab=config`} style={s.openSkill}>
                    {t("card.openSkill")}
                    <Icon.ArrowRight size={12} />
                  </Link>
                </>
              )}
            </>
          ) : (
            <Button kind="primary" size="sm" icon="Sparkles" full onClick={onAccept} disabled={busy || editing}>
              {accept.isPending ? t("card.accepting") : t("card.acceptAsSkill")}
            </Button>
          )}
          {!candidate.accepted && !editing && (
            <Button kind="ghost" size="sm" icon="Edit" full onClick={startEdit} disabled={busy}>
              {t("card.editFirst")}
            </Button>
          )}
          <Button kind="ghost" size="sm" icon="X" full onClick={() => reject.mutate(candidate.id)} disabled={busy}>
            {reject.isPending ? t("card.rejecting") : t("card.reject")}
          </Button>
        </div>
      </div>
    </div>
  );
}
