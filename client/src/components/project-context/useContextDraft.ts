/* useContextDraft — the unsaved Context selection. Owned by the editor, so it
   survives switching tabs; the tab gets the value and `onDraftChange`. */
"use client";

import React from "react";
import { useActiveRepo } from "@/lib/repo-context";

export interface ContextDraft {
  /** The repository the tab shows. */
  repoId: string | null;
  /** null = no unsaved changes for that repository. */
  paths: string[] | null;
}

/**
 * Only one repository can hold unsaved paths: switching repositories asks to
 * discard them first. A draft of another target (agent / skill) is dropped.
 */
export function useContextDraft(targetId: string) {
  const { repoId: activeRepoId, repos } = useActiveRepo();
  const [state, setState] = React.useState<(ContextDraft & { targetId: string }) | null>(null);

  // A stored active repo may no longer exist; fall back to the first one.
  const fallback = repos.some((r) => r.id === activeRepoId) ? activeRepoId : (repos[0]?.id ?? null);
  const repoId = state?.repoId ?? fallback;
  const paths = state?.targetId === targetId ? state.paths : null;

  const onDraftChange = React.useCallback(
    (next: ContextDraft) => setState({ ...next, targetId }),
    [targetId],
  );

  return { draft: { repoId, paths } satisfies ContextDraft, onDraftChange, dirty: paths != null };
}
