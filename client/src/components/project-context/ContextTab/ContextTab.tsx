/* ContextTab — attach repository documents to an agent or a skill. Shared by
   both editors; the editor owns the draft (see `useContextDraft`). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, EmptyState, ErrorState, SelectInput, Skeleton } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useProjectAttachments, useProjectDocuments } from "@/lib/hooks/project-context";
import { useActiveRepo } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { FilterInput } from "../FilterInput";
import { PreviewDrawer } from "../PreviewDrawer";
import { filterDocs, orderRows } from "../helpers";
import type { ContextDraft } from "../useContextDraft";
import { ContextFooter } from "./_components/ContextFooter";
import { DocumentRow } from "./_components/DocumentRow";
import { useContextSelection } from "./useContextSelection";
import { useRowReorder } from "./useRowReorder";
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
  const [filter, setFilter] = React.useState("");
  const [preview, setPreview] = React.useState<string | null>(null);

  const attachments = attachmentsQ.data;
  const docs = docsQ.data?.documents ?? [];
  const selection = useContextSelection({
    mode,
    targetId,
    draft,
    onDraftChange,
    skill,
    effectiveSkillIds,
    docs,
    attachments,
  });
  const { saved, selected, shown, own, over, agentOver, saving, toggle, move, moveOnto } = selection;
  // With rows hidden a move could swap with an invisible document.
  const reorderDisabled = filter.trim() !== "";
  const reorderFor = useRowReorder({ selected, disabled: reorderDisabled, move, moveOnto });

  if (repos.length === 0) {
    return reposLoaded ? <p style={s.hint}>{t("tab.noRepo")}</p> : <Skeleton height={44} />;
  }

  const pickRepo = (next: string) => {
    if (saving) return;
    if (selection.dirty && !window.confirm(t("tab.discardConfirm"))) return;
    setPreview(null);
    selection.switchRepo(next);
  };

  const submit = async () => {
    if (await selection.submit()) toast.success(t("tab.saved"));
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

  // Only without data: a failed background refetch keeps what is loaded.
  if (!docsQ.data || !attachments) {
    const loadError = docsQ.error ?? attachmentsQ.error;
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
          <p>{t("tab.skillOrderNote")}</p>
          {skill && <p>{t("usedBy", { count: skill.used_by.length })}</p>}
        </div>
      )}
      <div style={s.controls}>
        {picker}
        <div style={s.filter}>
          <FilterInput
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
          <p style={s.hint}>{t("tab.orderHint")}</p>
          {reorderDisabled && <p style={s.hint}>{t("tab.reorderDisabled")}</p>}
          <ul style={s.list} aria-label={title}>
            {visible.length === 0 && <li style={s.hint}>{t("filter.noMatch", { q: filter })}</li>}
            {visible.map(({ path, doc }) => (
              <DocumentRow
                key={path}
                path={path}
                doc={doc}
                attached={selected.includes(path)}
                onToggle={() => toggle(path)}
                onPreview={() => setPreview(path)}
                reorder={reorderFor(path)}
              />
            ))}
          </ul>
        </>
      )}

      <ContextFooter
        mode={mode}
        shown={shown}
        unreadable={own.unreadable}
        over={over}
        agentOver={agentOver}
        dirty={selection.dirty}
        saving={saving}
        canSave={selection.canSave}
        saveError={selection.saveError}
        onSave={() => void submit()}
        onCancel={selection.cancel}
      />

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
