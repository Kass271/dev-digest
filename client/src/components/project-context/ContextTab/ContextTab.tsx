/* ContextTab — attach repository documents to an agent or a skill. Shared by
   both editors; the editor owns the draft (see `useContextDraft`). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, SelectInput, Skeleton } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useProjectAttachments, useProjectDocuments } from "@/lib/hooks/project-context";
import { PROJECT_CONTEXT_LIMITS, fmt } from "@/lib/project-context";
import { useActiveRepo } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { FilterInput } from "../FilterInput";
import { PreviewDrawer } from "../PreviewDrawer";
import { errorMessage, filterDocs, orderRows } from "../helpers";
import type { ContextDraft } from "../useContextDraft";
import { DRAG_MIME } from "./constants";
import { DocumentRow, type RowReorder } from "./_components/DocumentRow";
import { useContextSelection } from "./useContextSelection";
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
  const [dragPath, setDragPath] = React.useState<string | null>(null);
  /** The Move button just pressed, until its row has taken the focus back. */
  const [pressed, setPressed] = React.useState<{ path: string; delta: -1 | 1 } | null>(null);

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
  // With rows hidden a move could swap with an invisible document.
  const reorderDisabled = filter.trim() !== "";

  const reorderFor = (path: string): RowReorder | undefined => {
    const index = selected.indexOf(path);
    if (index < 0) return undefined;
    return {
      index,
      count: selected.length,
      disabled: reorderDisabled,
      dragging: dragPath === path,
      refocus: pressed?.path === path ? pressed.delta : null,
      onRefocused: () => setPressed(null),
      onMove: (delta) => {
        setPressed({ path, delta });
        move(path, delta);
      },
      onDragStart: (e) => {
        setDragPath(path);
        e.dataTransfer?.setData(DRAG_MIME, path);
      },
      onDragOver: (e) => {
        if (dragPath && !reorderDisabled) e.preventDefault();
      },
      onDrop: (e) => {
        e.preventDefault();
        // `dragPath` is only set by our own rows, so foreign drops are ignored.
        if (dragPath && !reorderDisabled) moveOnto(dragPath, path);
        setDragPath(null);
      },
      onDragEnd: () => setDragPath(null),
    };
  };
  const max = fmt(PROJECT_CONTEXT_LIMITS.MAX_CONTEXT_CHARS_PER_CALL);
  const saveError = selection.saveError ? errorMessage(selection.saveError, "errors.generic") : null;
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
          {own.unreadable && <p>{t("tab.tooLargeWarning")}</p>}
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
        <Button kind="primary" icon="Check" onClick={() => void submit()} disabled={!selection.canSave}>
          {saving ? t("tab.saving") : t("tab.save")}
        </Button>
        <Button kind="ghost" onClick={selection.cancel} disabled={!selection.dirty || saving}>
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
