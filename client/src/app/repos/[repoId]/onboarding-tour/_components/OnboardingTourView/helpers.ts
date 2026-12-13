import type { OnboardingTourResponse } from "@devdigest/shared";

/** `acme/payments-api` → `payments-api`. */
export function repoShortName(fullName: string): string {
  return fullName.slice(fullName.indexOf("/") + 1);
}

/** Message key of the header meta line; the file count is left out when unknown. */
export function metaKey(filesIndexed: number | null): "header.metaWithFiles" | "header.metaRefreshed" {
  return filesIndexed === null ? "header.metaRefreshed" : "header.metaWithFiles";
}

/** The "index changed" hint: a shown tour that is stale, with no generation running. */
export function showIndexHint(data: OnboardingTourResponse, pending: boolean): boolean {
  return data.tour !== null && data.index_changed && !data.generating && !pending;
}
