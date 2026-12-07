/* hooks/smart-diff.ts — React Query hook for the role-grouped "Files changed" tab.
   Keys come from the `smartDiffKeys` factory; finding actions invalidate them
   (see useFindingAction in reviews.ts) because finding_lines depend on dismissals. */
"use client";

import { useQuery } from "@tanstack/react-query";
import { getPrSmartDiff } from "../api";

/** Query-key factory — never hand-type these keys elsewhere. */
export const smartDiffKeys = {
  all: ["smart-diff"] as const,
  pr: (prId: string) => [...smartDiffKeys.all, "pr", prId] as const,
};

export function useSmartDiff(prId: string | null) {
  return useQuery({
    queryKey: smartDiffKeys.pr(prId ?? ""),
    queryFn: () => getPrSmartDiff(prId!),
    enabled: !!prId,
  });
}
