/* EvalCaseEditor — modal to create / edit an eval case, or to review a draft
   made from a finding. Nothing is persisted until Save. All diff and PR text is
   rendered as plain text (<textarea>, <input>, <pre>), never Markdown or HTML. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Checkbox, FormField, Modal, Tabs, Textarea, TextInput, Toggle } from "@devdigest/ui";
import type { EvalCase, EvalCaseDraft, EvalCaseListItem, EvalRunSummary } from "@devdigest/shared";
import { ApiError } from "../../lib/api";
import { useCreateEvalCase, useEvalCases, useStartEvalRun, useUpdateEvalCase } from "../../lib/hooks/evals";
import { INPUT_TABS, diffMaxChars, type InputTab } from "./constants";
import { appendSkeleton, hasMustNotFlag, parseDiffFiles, skeletonText, validateDraft } from "./helpers";
import { s } from "./styles";

export interface EvalCaseEditorProps {
  agentId: string;
  agentName?: string;
  /** Existing case to edit (a list item also supplies the last-run panel). */
  evalCase?: EvalCase | EvalCaseListItem;
  /** Draft from a finding; persisted only on Save. */
  draft?: EvalCaseDraft;
  onClose: () => void;
  onSaved?: (saved: EvalCase) => void;
  onRunStarted?: (run: EvalRunSummary) => void;
}

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

export function EvalCaseEditor({ agentId, agentName, evalCase, draft, onClose, onSaved, onRunStarted }: EvalCaseEditorProps) {
  const t = useTranslations("evalCase");
  const src = evalCase ?? draft;
  const initial = React.useMemo(
    () => ({
      name: src?.name ?? "",
      diff: src?.input_diff ?? "",
      prTitle: src?.input_meta?.title ?? "",
      prDescription: src?.input_meta?.description ?? "",
      expectedText: src ? pretty(src.expected_output) : skeletonText(),
    }),
    // The editor is mounted per open; props are the initial values only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // The draft lives here, in the modal root, so tab switches never lose it.
  const [fields, setFields] = React.useState(initial);
  const [baseline, setBaseline] = React.useState(initial);
  const [savedId, setSavedId] = React.useState<string | null>(evalCase?.id ?? null);
  const [tab, setTab] = React.useState<InputTab>("diff");
  const [confirmed, setConfirmed] = React.useState(false);
  const [runOnSave, setRunOnSave] = React.useState(false);
  const [askDiscard, setAskDiscard] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const cases = useEvalCases(agentId);
  const create = useCreateEvalCase(agentId);
  const update = useUpdateEvalCase();
  const startRun = useStartEvalRun(agentId);
  const busy = create.isPending || update.isPending || startRun.isPending;

  const set = (patch: Partial<typeof fields>) => setFields((f) => ({ ...f, ...patch }));
  const dirty = JSON.stringify(fields) !== JSON.stringify(baseline);
  const others = (cases.data ?? []).filter((c) => c.id !== savedId);
  const issue = validateDraft(fields, {
    existingNames: others.map((c) => c.name),
    caseCount: cases.data?.length ?? 0,
    isNew: savedId === null,
  });
  const needsConfirm = !!draft && hasMustNotFlag(initial.expectedText) && hasMustNotFlag(fields.expectedText);
  const canSave = !issue && !busy && (!needsConfirm || confirmed) && (savedId === null || dirty);
  const files = React.useMemo(
    () => (fields.diff.length > diffMaxChars ? [] : parseDiffFiles(fields.diff)),
    [fields.diff],
  );

  const issueText = issue ? t(`issue.${issue.key}`, issue.values) : null;
  const errorText = (e: unknown) => (e instanceof ApiError ? `${e.code ? e.code + ": " : ""}${e.message}` : String(e));

  const requestClose = () => (dirty ? setAskDiscard(true) : onClose());

  const save = async () => {
    setServerError(null);
    const expected = JSON.parse(fields.expectedText) as EvalCase["expected_output"];
    const input = {
      owner_kind: "agent" as const,
      name: fields.name.trim(),
      input_diff: fields.diff,
      input_meta: fields.prTitle || fields.prDescription ? { title: fields.prTitle, description: fields.prDescription } : null,
      expected_output: expected,
      source_finding_id: draft?.source_finding_id ?? evalCase?.source_finding_id ?? null,
    };
    let saved: EvalCase;
    try {
      saved = savedId ? await update.mutateAsync({ id: savedId, input }) : await create.mutateAsync(input);
    } catch (e) {
      setServerError(errorText(e));
      return;
    }
    setSavedId(saved.id);
    setBaseline(fields);
    onSaved?.(saved);
    if (runOnSave) {
      if (!(await run(saved.id))) return;
    }
    onClose();
  };

  const run = async (id: string): Promise<boolean> => {
    setServerError(null);
    try {
      const r = await startRun.mutateAsync([id]);
      onRunStarted?.(r);
      return true;
    } catch (e) {
      setServerError(errorText(e));
      return false;
    }
  };

  const lastRun = evalCase && "status" in evalCase ? evalCase : null;
  const tabs = INPUT_TABS.map((k) => ({ key: k, label: t(`tabs.${k}`) }));

  return (
    <Modal
      width={1100}
      title={fields.name ? t("titleNamed", { name: fields.name }) : t("title")}
      subtitle={agentName ? t("subtitle", { agent: agentName }) : undefined}
      onClose={requestClose}
      footer={
        <div style={s.footer}>
          <Toggle on={runOnSave} onChange={setRunOnSave} ariaLabel={t("runOnSave")} />
          <span>{t("runOnSave")}</span>
          <div style={s.spacer} />
          {askDiscard ? (
            <div role="alert" style={s.footer}>
              <strong>{t("discard.title")}</strong>
              <Button kind="secondary" onClick={() => setAskDiscard(false)}>
                {t("discard.keep")}
              </Button>
              <Button kind="danger" onClick={onClose}>
                {t("discard.confirm")}
              </Button>
            </div>
          ) : (
            <>
              <Button kind="secondary" onClick={requestClose}>
                {t("cancel")}
              </Button>
              <Button kind="secondary" icon="Play" disabled={!savedId || dirty || busy} onClick={() => savedId && run(savedId)}>
                {t("runCase")}
              </Button>
              <Button kind="primary" icon="Check" disabled={!canSave} onClick={save}>
                {busy ? t("saving") : t("save")}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div style={s.grid}>
        <div style={s.left}>
          <FormField label={t("name")} required>
            <TextInput value={fields.name} onChange={(v) => set({ name: v })} mono aria-label={t("name")} />
          </FormField>
          <FormField label={t("input")}>
            <Tabs tabs={tabs} value={tab} onChange={(k) => setTab(k as InputTab)} pad="0" />
            <div style={s.tabBody}>
              {tab === "diff" && (
                <>
                  {draft?.warnings.includes("diff_unavailable") && <div style={s.notice}>{t("diffUnavailable")}</div>}
                  <Textarea
                    mono
                    rows={14}
                    value={fields.diff}
                    onChange={(v) => set({ diff: v })}
                    placeholder={t("diffPlaceholder")}
                    ariaLabel={t("diffLabel")}
                  />
                </>
              )}
              {tab === "files" &&
                (files.length === 0 ? (
                  <div style={s.notice}>{t("filesEmpty")}</div>
                ) : (
                  <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
                    {files.map((f) => (
                      <li key={f.path} style={s.fileRow}>
                        <span className="mono">{f.path}</span>
                        <span className="mono">{`+${f.additions} −${f.deletions}`}</span>
                      </li>
                    ))}
                  </ul>
                ))}
              {tab === "meta" && (
                <>
                  <FormField label={t("prTitle")}>
                    <TextInput value={fields.prTitle} onChange={(v) => set({ prTitle: v })} aria-label={t("prTitle")} />
                  </FormField>
                  <FormField label={t("prDescription")}>
                    <Textarea rows={8} value={fields.prDescription} onChange={(v) => set({ prDescription: v })} ariaLabel={t("prDescription")} />
                  </FormField>
                </>
              )}
            </div>
          </FormField>
        </div>
        <div style={s.right}>
          <div style={s.expectedHead}>
            <strong>{t("expected")}</strong>
            <span style={s.badge(!issue || issue.field !== "expected")} role="status">
              {issue?.field === "expected" ? issueText : t("validJson")}
            </span>
            <div style={s.spacer} />
            <Button kind="secondary" size="sm" onClick={() => set({ expectedText: appendSkeleton(fields.expectedText) })}>
              {t("skeleton")}
            </Button>
          </div>
          <Textarea
            mono
            rows={16}
            value={fields.expectedText}
            onChange={(v) => set({ expectedText: v })}
            ariaLabel={t("expectedAria")}
          />
          {needsConfirm && (
            <Checkbox checked={confirmed} onChange={setConfirmed} label={t("confirmMustNotFlag")} ariaLabel={t("confirmMustNotFlag")} />
          )}
          <div style={s.panel}>
            {lastRun && lastRun.status !== "never_run" ? (
              <>
                <strong>{t(`lastRun.${lastRun.status}`)}</strong>
                {" · "}
                {t("lastRun.detail", { expected: lastRun.expected_output.filter((e) => e.kind === "must_find").length, got: lastRun.got ?? 0 })}
                {lastRun.last_duration_ms != null && ` · ${t("lastRun.durationSeconds", { seconds: (lastRun.last_duration_ms / 1000).toFixed(1) })}`}
                {lastRun.last_cost_usd != null && ` · ${t("lastRun.cost", { cost: lastRun.last_cost_usd.toFixed(2) })}`}
              </>
            ) : (
              t("lastRun.never")
            )}
          </div>
          {issue && issue.field !== "expected" && <div style={s.error}>{issueText}</div>}
          {serverError && (
            <div role="alert" style={s.error}>
              {serverError}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
