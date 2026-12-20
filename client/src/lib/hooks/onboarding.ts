/* hooks/onboarding.ts — React Query hooks for the Onboarding Tour page
   (/repos/:repoId/onboarding-tour). Keys come from the `onboardingKeys`
   factory; the generate mutation owns its cache update. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, generateOnboardingTour, getOnboardingTour } from "../api";
import { ONBOARDING_POLL_MS } from "../onboarding";

/** Query-key factory — never hand-type these keys elsewhere. */
export const onboardingKeys = {
  all: ["onboarding"] as const,
  tour: (repoId: string) => [...onboardingKeys.all, "tour", repoId] as const,
};

/** The stored tour; polls while the server reports a running generation. */
export function useOnboardingTour(repoId: string) {
  return useQuery({
    queryKey: onboardingKeys.tour(repoId),
    queryFn: () => getOnboardingTour(repoId),
    enabled: !!repoId,
    // The page renders the load error inline.
    meta: { silentError: true },
    // Coming back to the page must see a generation that started meanwhile (FR-027).
    refetchOnMount: "always",
    refetchInterval: (q) => (q.state.data?.generating ? ONBOARDING_POLL_MS : false),
  });
}

/** Generate (or regenerate) the tour. Errors are rendered inline on the page. */
export function useGenerateOnboardingTour(repoId: string) {
  const qc = useQueryClient();
  const queryKey = onboardingKeys.tour(repoId);
  return useMutation({
    // Per repository: switching repos drops the pending / error state of the other one.
    mutationKey: queryKey,
    mutationFn: () => generateOnboardingTour(repoId),
    meta: { silentError: true },
    onSuccess: (res) => qc.setQueryData(queryKey, res),
    // Someone else's generation is running: refetch, so polling starts.
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409 && err.code === "onboarding_in_progress") {
        return qc.invalidateQueries({ queryKey });
      }
    },
  });
}
