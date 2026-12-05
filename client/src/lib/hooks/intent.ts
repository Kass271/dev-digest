/* hooks/intent.ts — React Query hooks for the PR intent panel
   (Overview tab). Keys come from the `intentKeys` factory; the derive mutation
   owns its cache update. Nothing here auto-derives: viewing a PR never calls
   the LLM — only the user's "Derive intent" / "Re-derive" click does. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { derivePrIntent, getPrIntent } from "../api";

/** Query-key factory — never hand-type these keys elsewhere. */
export const intentKeys = {
  all: ["intent"] as const,
  pr: (prId: string) => [...intentKeys.all, "pr", prId] as const,
};

/** The derive error is rendered inline in the panel, not as a toast. */
const INLINE_ERROR_META = { silentError: true } as const;

export function usePrIntent(prId: string) {
  return useQuery({
    queryKey: intentKeys.pr(prId),
    queryFn: () => getPrIntent(prId),
    enabled: !!prId,
  });
}

/** Derive (or force re-derive); the response replaces the cached intent. */
export function useDeriveIntent(prId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { force: boolean }) => derivePrIntent(prId, input),
    meta: INLINE_ERROR_META,
    onSuccess: (res) => qc.setQueryData(intentKeys.pr(prId), res),
  });
}
