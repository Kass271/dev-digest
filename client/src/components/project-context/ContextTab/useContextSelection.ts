/* The Context tab's selection: what is attached, how big it is, whether it may
   be saved, and saving it. The draft itself is owned by the editor. */
"use client";

import type { ProjectContextAttachments, ProjectDocument, SkillDetail } from "@devdigest/shared";
import { useSaveAgentContext, useSaveSkillContext } from "@/lib/hooks/project-context";
import {
  agentEffective,
  moveBy,
  movePath,
  overLimit,
  samePathOrder,
  selectionSize,
} from "../helpers";
import type { ContextDraft } from "../useContextDraft";
import { useSkillAgentBudget } from "./useSkillAgentBudget";

export function useContextSelection({
  mode,
  targetId,
  draft,
  onDraftChange,
  skill,
  effectiveSkillIds,
  docs,
  attachments,
}: {
  mode: "agent" | "skill";
  targetId: string;
  draft: ContextDraft;
  onDraftChange: (next: ContextDraft) => void;
  skill: SkillDetail | undefined;
  effectiveSkillIds: string[] | undefined;
  docs: readonly ProjectDocument[];
  attachments: ProjectContextAttachments | undefined;
}) {
  const { repoId } = draft;
  const saveAgent = useSaveAgentContext();
  const saveSkill = useSaveSkillContext();
  const save = mode === "agent" ? saveAgent : saveSkill;

  const saved =
    (mode === "agent"
      ? attachments?.agents.find((a) => a.agent_id === targetId)
      : attachments?.skills.find((r) => r.skill_id === targetId)
    )?.paths ?? [];
  const selected = draft.paths ?? saved;
  const agentBudget = useSkillAgentBudget(mode === "skill" ? skill : undefined, selected, docs, attachments);

  const own = selectionSize(selected, docs);
  const shown =
    mode === "agent"
      ? selectionSize(agentEffective(selected, effectiveSkillIds ?? [], attachments?.skills ?? []), docs)
      : own;
  // Too large to read only counts for the documents selected here.
  const over = overLimit(shown.chars, own.unreadable);
  const checking = mode === "agent" ? effectiveSkillIds === undefined : agentBudget.loading;
  const dirty = draft.paths != null;

  /** Draft `next`; a selection equal to the saved one is not a change. */
  const change = (next: string[]) => {
    if (save.isPending) return;
    save.reset();
    onDraftChange({ repoId, paths: samePathOrder(next, saved) ? null : next });
  };

  /** Checking appends at the end of the order; unchecking removes. */
  const toggle = (path: string) =>
    change(selected.includes(path) ? selected.filter((p) => p !== path) : [...selected, path]);

  /** Move a checked document one step up or down. */
  const move = (path: string, delta: -1 | 1) => change(moveBy(selected, path, delta));

  /** Put a checked document at the position of another checked one. */
  const moveOnto = (path: string, target: string) =>
    change(movePath(selected, path, selected.indexOf(target)));

  /** Drop the draft and show `next`. */
  const switchRepo = (next: string | null) => {
    save.reset();
    onDraftChange({ repoId: next, paths: null });
  };

  /** True once saved; a failure is left in `saveError`. */
  const submit = async () => {
    if (!repoId) return false;
    const paths = [...selected];
    try {
      // The save hook caches the returned row before this resolves, so the
      // checkboxes never flash back to the old selection.
      if (mode === "agent") await saveAgent.mutateAsync({ repoId, agentId: targetId, paths });
      else await saveSkill.mutateAsync({ repoId, skillId: targetId, paths });
    } catch {
      return false;
    }
    onDraftChange({ repoId, paths: null });
    return true;
  };

  return {
    saved,
    selected,
    dirty,
    shown,
    own,
    over,
    agentOver: agentBudget.over,
    canSave: dirty && !over && !agentBudget.over && !checking && !save.isPending,
    saving: save.isPending,
    saveError: save.error,
    toggle,
    move,
    moveOnto,
    switchRepo,
    cancel: () => switchRepo(repoId),
    submit,
  };
}
