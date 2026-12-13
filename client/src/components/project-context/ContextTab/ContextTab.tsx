/* ContextTab — attach repository documents to an agent or a skill. Shared by
   both editors; the editor owns the draft (see `useContextDraft`). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox, EmptyState, ErrorState, SelectInput, Skeleton, TextInput } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  useProjectAttachments,
  useProjectDocuments,
  useSaveAgentContext,
  useSaveSkillContext,
} from "@/lib/hooks/project-context";
import { PROJECT_CONTEXT_LIMITS, estimateDocTokens, fmt } from "@/lib/project-context";
import { useActiveRepo } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { PreviewDrawer } from "../PreviewDrawer";
import {
  agentEffective,
  comparePaths,
  errorMessage,
  filterDocs,
  orderRows,
  overLimit,
  samePaths,
  selectionSize,
} from "../helpers";
import type { ContextDraft } from "../useContextDraft";
import { useSkillAgentBudget } from "./useSkillAgentBudget";
import { s } from "./styles";

export function ContextTab({
  mode,
  targetId,
  draft,
  onDraftChange,
  skill,
  effectiveSkillIds,
}: {
  mode: "agent" | "skill";
  targetId: string;
  draft: ContextDraft;
  onDraftChange: (next: ContextDraft) => void;
  /** Skill mode: the edited skill (usage note and per-agent budget check). */
  skill?: SkillDetail;
  /** Agent mode: ids of the agent's enabled linked skills; undefined while loading. */
  effectiveSkillIds?: string[];
}) {
  const t = useTranslations("context");
  const toast = useToast();
  const { repos, reposLoaded } = useActiveRepo();
  const { repoId } = draft;
  const docsQ = useProjectDocuments(repoId);
  const attachmentsQ = useProjectAttachments(repoId);
  const saveAgent = useSaveAgentContext();
  const saveSkill = useSaveSkillContext();
  const save = mode === "agent" ? saveAgent : saveSkill;
  const [filter, setFilter] = React.useState("");
  const [preview, setPreview] = React.useState<string | null>(null);

  const attachments = attachmentsQ.data;
  const saved =
    (mode === "agent"
      ? attachments?.agents.find((a) => a.agent_id === targetId)
      : attachments?.skills.find((r) => r.skill_id === targetId)
    )?.paths ?? [];
  const selected = draft.paths ?? saved;
  const docs = docsQ.data?.documents ?? [];
  const agentBudget = useSkillAgentBudget(mode === "skill" ? skill : undefined, selected, docs, attachments);

  if (repos.length === 0) {
    return reposLoaded ? <p style={s.hint}>{t("tab.noRepo")}</p> : <Skeleton height={44} />;
  }

  const toggle = (path: string) => {
    if (save.isPending) return;
    save.reset();
    const next = selected.includes(path)
      ? selected.filter((p) => p !== path)
      : [...selected, path].sort(comparePaths);
    onDraftChange({ repoId, paths: samePaths(next, saved) ? null : next });
  };

  const pickRepo = (next: string) => {
    if (save.isPending) return;
    if (draft.paths != null && !window.confirm(t("tab.discardConfirm"))) return;
    save.reset();
    setPreview(null);
    onDraftChange({ repoId: next, paths: null });
  };

  const cancel = () => {
    save.reset();
    onDraftChange({ repoId, paths: null });
  };

  const submit = async () => {
    if (!repoId) return;
    const paths = [...selected].sort(comparePaths);
    try {
      // The save hook caches the returned row before this resolves, so the
      // checkboxes never flash back to the old selection.
      if (mode === "agent") await saveAgent.mutateAsync({ repoId, agentId: targetId, paths });
      else await saveSkill.mutateAsync({ repoId, skillId: targetId, paths });
    } catch {
      return; // shown inline under Save
    }
    onDraftChange({ repoId, paths: null });
    toast.success(t("tab.saved"));
  };

  const picker = (
    <div style={s.picker}>
      <SelectInput
        ariaLabel={t("tab.repository")}
        value={repoId ?? ""}
        onChange={pickRepo}
        options={repos.map((r) => ({ value: r.id, label: r.full_name }))}
      />
    </div>
  );
  const title = mode === "agent" ? t("tab.agentTitle") : t("tab.skillTitle");

  const loadError = docsQ.error ?? attachmentsQ.error;
  if (loadError || !docsQ.data || !attachments) {
    const code = loadError instanceof ApiError ? loadError.code : undefined;
    return (
      <div style={s.wrap}>
        <h2 style={s.h2}>{title}</h2>
        <div style={s.controls}>{picker}</div>
        {!loadError ? (
          <Skeleton height={120} />
        ) : code === "repo_not_cloned" ? (
          <p style={s.hint}>{t("notCloned")}</p>
        ) : code === "not_found" ? (
          <ErrorState body={t("errors.notFound")} />
        ) : (
          <ErrorState
            body={t("loadError")}
            onRetry={() => {
              void docsQ.refetch();
              void attachmentsQ.refetch();
            }}
          />
        )}
      </div>
    );
  }

  const rows = orderRows(docs, saved, selected);
  const visible = filterDocs(rows, filter);
  const own = selectionSize(selected, docs);
  const shown =
    mode === "agent"
      ? selectionSize(agentEffective(selected, effectiveSkillIds ?? [], attachments.skills), docs)
      : own;
  // Too large to read only counts for the documents selected here.
  const over = overLimit(shown.chars, own.unreadable);
  const max = fmt(PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL);
  const checking = mode === "agent" ? effectiveSkillIds === undefined : agentBudget.loading;
  const canSave = draft.paths != null && !over && !agentBudget.over && !checking && !save.isPending;
  const saveError = save.error ? errorMessage(save.error, "errors.generic") : null;
  const previewDoc = docs.find((d) => d.path === preview);

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{title}</h2>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {mode === "agent"
            ? t("tab.agentBadge", { attached: selected.length, total: rows.length })
            : t("tab.skillBadge", { attached: selected.length })}
        </Badge>
      </div>
      {mode === "skill" && (
        <div style={s.hint}>
          <p>{t("tab.inheritNote")}</p>
          {skill && <p>{t("usedBy", { count: skill.used_by.length })}</p>}
        </div>
      )}
      <div style={s.controls}>
        {picker}
        <div style={s.filter}>
          <TextInput
            aria-label={t("filter.label")}
            placeholder={t("filter.placeholder")}
            value={filter}
            onChange={setFilter}
          />
        </div>
      </div>
      {docsQ.data.truncated && <p style={s.hint}>{t("truncated")}</p>}

      {rows.length === 0 ? (
        <EmptyState icon="FileText" title={t("tab.emptyTitle")} body={t("tab.emptyBody")} />
      ) : (
        <>
          <p style={s.hint}>{t("tab.pathOrderHint")}</p>
          <ul style={s.list} aria-label={title}>
            {visible.length === 0 && <li style={s.hint}>{t("filter.noMatch", { q: filter })}</li>}
            {visible.map(({ path, doc }) => {
              const on = selected.includes(path);
              return (
                <li key={path} style={s.row(on)}>
                  <Checkbox checked={on} ariaLabel={path} onChange={() => toggle(path)} />
                  <span className="mono" style={s.path}>
                    {path}
                  </span>
                  {!doc && (
                    <Badge color="var(--warn)" bg="var(--bg-hover)">
                      {t("missing")}
                    </Badge>
                  )}
                  {doc?.source && <span style={s.meta}>{t(`source.${doc.source}`)}</span>}
                  {doc && doc.chars != null && (
                    <span style={s.meta}>{t("docTokens", { tokens: fmt(estimateDocTokens(doc.chars)) })}</span>
                  )}
                  {doc && doc.chars == null && <Badge color="var(--warn)">{t("tooLarge")}</Badge>}
                  {doc && (
                    <Button
                      kind="tertiary"
                      size="sm"
                      aria-label={`${t("tab.preview")} ${path}`}
                      onClick={() => setPreview(path)}
                    >
                      {t("tab.preview")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div style={s.footer} data-testid="context-budget">
        <span>{t("tab.total", { tokens: fmt(shown.tokens), chars: fmt(shown.chars), max })}</span>
        {mode === "agent" && (
          <>
            <span>{t("tab.perCallNote")}</span>
            <span>{t("tab.untrustedNote")}</span>
          </>
        )}
      </div>
      {(over || agentBudget.over) && (
        <div role="alert" style={s.warn}>
          {shown.chars > PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL && <p>{t("tab.overLimit", { max })}</p>}
          {own.unreadable && <p>{t("tab.tooLargeWarning")}</p>}
          {agentBudget.over && (
            <p>
              {t("errors.overBudget", {
                agent_name: agentBudget.over.name,
                chars: fmt(agentBudget.over.chars),
                limit: max,
              })}
            </p>
          )}
        </div>
      )}

      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={() => void submit()} disabled={!canSave}>
          {save.isPending ? t("tab.saving") : t("tab.save")}
        </Button>
        <Button kind="ghost" onClick={cancel} disabled={draft.paths == null || save.isPending}>
          {t("tab.cancel")}
        </Button>
      </div>
      {saveError && (
        <p role="alert" style={s.warn}>
          {t(saveError.key, saveError.values)}
        </p>
      )}

      {repoId && previewDoc && (
        <PreviewDrawer
          repoId={repoId}
          doc={previewDoc}
          attached={selected.includes(previewDoc.path)}
          onToggle={() => toggle(previewDoc.path)}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
