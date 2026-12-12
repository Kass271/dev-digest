/* hooks/blast.ts — React Query hook for the Overview tab's Blast radius section.
   Keys come from the `blastKeys` factory; never hand-type them elsewhere. */
"use client";

import { useQuery } from "@tanstack/react-query";
import { getPrBlast } from "../api";

/** Query-key factory. */
export const blastKeys = {
  all: ["blast"] as const,
  pr: (prId: string) => [...blastKeys.all, "pr", prId] as const,
};

export function usePrBlast(prId: string | null) {
  return useQuery({
    queryKey: blastKeys.pr(prId ?? ""),
    queryFn: () => getPrBlast(prId!),
    enabled: !!prId,
  });
}
