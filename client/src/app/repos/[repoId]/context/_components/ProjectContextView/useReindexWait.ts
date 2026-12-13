/* useReindexWait — Re-index runs the existing resync and waits until the index
   state's `updatedAt` advances, or 60 s; then the documents are reloaded. */
"use client";

import React from "react";
import { useInvalidateProjectContext } from "@/lib/hooks/project-context";
import { useRepoIntelStatus, useResyncRepoIntel } from "@/lib/hooks/repo-intel";

export const REINDEX_TIMEOUT_MS = 60_000;

export function useReindexWait(repoId: string) {
  const invalidate = useInvalidateProjectContext(repoId);
  // null = idle; `before` is unknown when the index state had not loaded yet.
  const [wait, setWait] = React.useState<{ before?: string } | null>(null);
  const waiting = wait != null;
  const updatedAt = useRepoIntelStatus(repoId, waiting).data?.updatedAt;
  const resync = useResyncRepoIntel(repoId);

  const finish = React.useCallback(() => {
    setWait(null);
    invalidate();
  }, [invalidate]);

  React.useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(finish, REINDEX_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waiting, finish]);

  React.useEffect(() => {
    if (!wait || !updatedAt) return;
    if (wait.before === undefined) setWait({ before: updatedAt });
    else if (wait.before !== updatedAt) finish();
  }, [wait, updatedAt, finish]);

  const start = () => {
    if (waiting) return;
    setWait({ before: updatedAt });
    // A failed request will never advance the index: stop waiting at once.
    resync.mutate(undefined, { onError: () => setWait(null) });
  };

  return { waiting, start, updatedAt };
}
