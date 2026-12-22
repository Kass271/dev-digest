export interface PullRequest {
  number: number;
  title: string;
  draft: boolean;
  updatedAt: string;
}

export interface StalePr {
  number: number;
  title: string;
  idleDays: number;
  label: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function idleDays(updatedAt: string): number {
  return Math.floor((Date.now() - new Date(updatedAt).getTime()) / DAY_MS);
}

export function ageLabel(days: number): string {
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  return `${Math.floor(days / 7)} weeks ago`;
}

export function findStalePullRequests(prs: PullRequest[], thresholdDays = 7): StalePr[] {
  return prs
    .filter((pr) => !pr.draft)
    .map((pr) => ({ pr, days: idleDays(pr.updatedAt) }))
    .filter(({ days }) => days >= thresholdDays)
    .sort((a, b) => b.days - a.days)
    .map(({ pr, days }) => ({ number: pr.number, title: pr.title, idleDays: days, label: ageLabel(days) }));
}
