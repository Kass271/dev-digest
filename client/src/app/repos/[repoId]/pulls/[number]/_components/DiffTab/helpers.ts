import type { FindingRecord, PrFile, ReviewRecord, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import { SEVERITY_ORDER } from "../../constants";

/** Newest `kind === "review"` record (API returns newest first) — same rule as the server. */
export function latestReview(reviews: ReviewRecord[] | undefined): ReviewRecord | undefined {
  return reviews?.find((r) => r.kind === "review");
}

/** Most severe first; stable for equal severities. */
export function sortBySeverity(findings: FindingRecord[]): FindingRecord[] {
  return [...findings].sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9));
}

export interface RoleGroup {
  role: SmartDiffRole;
  files: PrFile[];
}

/** Smart-diff order over `pr.files` data; paths the smart diff doesn't know go to `unmatched`. */
export function groupFilesByRole(
  files: PrFile[],
  smart: SmartDiff | undefined,
): { groups: RoleGroup[]; unmatched: PrFile[] } {
  if (!smart) return { groups: [], unmatched: files };
  const byPath = new Map(files.map((f) => [f.path, f]));
  const seen = new Set<string>();
  const groups: RoleGroup[] = [];
  for (const g of smart.groups) {
    const gf: PrFile[] = [];
    for (const sf of g.files) {
      const f = byPath.get(sf.path);
      if (f && !seen.has(sf.path)) {
        gf.push(f);
        seen.add(sf.path);
      }
    }
    if (gf.length > 0) groups.push({ role: g.role, files: gf });
  }
  return { groups, unmatched: files.filter((f) => !seen.has(f.path)) };
}

export function diffTotals(files: PrFile[]): { additions: number; deletions: number } {
  return files.reduce(
    (t, f) => ({ additions: t.additions + (f.additions ?? 0), deletions: t.deletions + (f.deletions ?? 0) }),
    { additions: 0, deletions: 0 },
  );
}
