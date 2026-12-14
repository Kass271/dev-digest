/* hooks/brief.ts — React Query hooks for the PR Why + Risk Brief on the PR
   Overview tab. Keys come from the `briefKeys` factory; the generate mutation
   owns its cache update. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, generateBrief, getBrief } from "../api";
import { BRIEF_POLL_MS } from "../brief";

/** Query-key factory — never hand-type these keys elsewhere. */
export const briefKeys = {
  all: ["brief"] as const,
  pr: (prId: string | null) => [...briefKeys.all, "pr", prId] as const,
};

/** The stored brief; polls while the server reports a running generation. */
export function usePrBrief(prId: string | null) {
  return useQuery({
    queryKey: briefKeys.pr(prId),
    queryFn: () => getBrief(prId!),
    enabled: !!prId,
    // The section shows the load error inline.
    meta: { silentError: true },
    // Coming back to the tab must see a new head SHA or a generation started meanwhile.
    refetchOnMount: "always",
    refetchInterval: (q) => (q.state.data?.generating ? BRIEF_POLL_MS : false),
  });
}

/** Generate (or regenerate) the brief. Errors are rendered inline in the section. */
export function useGenerateBrief(prId: string) {
  const qc = useQueryClient();
  const queryKey = briefKeys.pr(prId);
  return useMutation({
    // Per PR: switching PRs drops the pending / error state of the other one.
    mutationKey: queryKey,
    mutationFn: () => generateBrief(prId),
    meta: { silentError: true },
    onSuccess: (res) => qc.setQueryData(queryKey, res),
    // Someone else's generation is running: refetch, so polling starts.
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409 && err.code === "brief_in_progress") {
        return qc.invalidateQueries({ queryKey });
      }
    },
  });
}
