/* hooks/conventions.ts — React Query hooks for the Conventions screen
   (/repos/:repoId/conventions). Keys come from the `conventionKeys` factory;
   every mutation owns its cache update / invalidation. Accepting a candidate
   (re)builds the repo's conventions skill, so it also invalidates skills. */
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ConventionCandidate } from "@devdigest/shared";
import {
  acceptConvention,
  extractConventions,
  listConventions,
  rejectConvention,
  updateConvention,
} from "../api";
import { skillKeys } from "./skills";

/** Query-key factory — never hand-type these keys elsewhere. */
export const conventionKeys = {
  all: ["conventions"] as const,
  list: (repoId: string) => [...conventionKeys.all, "list", repoId] as const,
};

/** The extract error (409 repo_not_indexed, …) is rendered inline on the page. */
const INLINE_ERROR_META = { silentError: true } as const;

/** Replace one candidate in a repo's cached list (no-op when not cached). */
function patchCandidate(qc: QueryClient, repoId: string, next: ConventionCandidate) {
  qc.setQueryData<ConventionCandidate[]>(conventionKeys.list(repoId), (prev) =>
    prev?.map((c) => (c.id === next.id ? next : c)),
  );
}

export function useConventions(repoId: string) {
  return useQuery({
    queryKey: conventionKeys.list(repoId),
    queryFn: () => listConventions(repoId),
    enabled: !!repoId,
  });
}

/** Run (or re-run) the LLM extraction; the result replaces the cached list. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => extractConventions(repoId),
    meta: INLINE_ERROR_META,
    onSuccess: (list) => qc.setQueryData(conventionKeys.list(repoId), list),
  });
}

/** "Edit first" — rewrite the rule before accepting. */
export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, rule }: { id: string; rule: string }) => updateConvention(id, { rule }),
    onSuccess: (saved) => patchCandidate(qc, repoId, saved),
  });
}

/** Accept as Skill — marks the candidate accepted and rebuilds the repo skill. */
export function useAcceptConvention(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => acceptConvention(id),
    onSuccess: (res) => {
      patchCandidate(qc, repoId, res.convention);
      qc.invalidateQueries({ queryKey: skillKeys.all });
    },
  });
}

/** Reject — deletes the candidate; it disappears from the list. */
export function useRejectConvention(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => rejectConvention(id),
    onSuccess: (_res, id) =>
      qc.setQueryData<ConventionCandidate[]>(conventionKeys.list(repoId), (prev) =>
        prev?.filter((c) => c.id !== id),
      ),
  });
}
