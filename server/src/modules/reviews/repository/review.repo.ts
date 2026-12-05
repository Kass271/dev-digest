import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import {
  PR_LIST_FINDINGS_PREVIEW,
  type Finding,
  type PrFindingCounts,
  type PrFindingPreview,
} from '@devdigest/shared';
import type { FindingRow, PullRow } from '../../../db/rows.js';

export type ReviewRow = typeof t.reviews.$inferSelect;

// ---- reviews + findings ---------------------------------------------------

export async function insertReview(
  db: Db,
  values: {
    workspaceId: string;
    prId: string;
    agentId: string | null;
    runId: string | null;
    kind: 'summary' | 'review';
    verdict: string | null;
    summary: string | null;
    score: number | null;
    model: string | null;
  },
): Promise<ReviewRow> {
  const [row] = await db.insert(t.reviews).values(values).returning();
  return row!;
}

export async function insertFindings(
  db: Db,
  reviewId: string,
  findings: Finding[],
): Promise<FindingRow[]> {
  if (findings.length === 0) return [];
  const rows = await db
    .insert(t.findings)
    .values(
      findings.map((f) => ({
        reviewId,
        file: f.file,
        startLine: f.start_line,
        endLine: f.end_line,
        severity: f.severity,
        category: f.category,
        title: f.title,
        rationale: f.rationale,
        suggestion: f.suggestion ?? null,
        confidence: f.confidence,
        kind: f.kind ?? 'finding',
        trifectaComponents: f.trifecta_components ?? null,
        outsideIntent: f.outside_intent ?? null,
      })),
    )
    .returning();
  return rows;
}

/** Reviews for a PR (newest first), each with its findings. */
export async function reviewsForPull(
  db: Db,
  prId: string,
): Promise<{ review: ReviewRow; findings: FindingRow[] }[]> {
  const reviews = await db
    .select()
    .from(t.reviews)
    .where(eq(t.reviews.prId, prId))
    .orderBy(desc(t.reviews.createdAt));
  if (reviews.length === 0) return [];
  const ids = reviews.map((r) => r.id);
  const findings = await db.select().from(t.findings).where(inArray(t.findings.reviewId, ids));
  return reviews.map((review) => ({
    review,
    findings: findings.filter((f) => f.reviewId === review.id),
  }));
}

export async function getReview(db: Db, reviewId: string): Promise<ReviewRow | undefined> {
  const [row] = await db.select().from(t.reviews).where(eq(t.reviews.id, reviewId));
  return row;
}

/** Delete a whole review (one agent's run) + its findings (cascade), scoped
 *  to the workspace. Returns false if not found in the workspace. */
export async function deleteReview(
  db: Db,
  workspaceId: string,
  reviewId: string,
): Promise<boolean> {
  const rows = await db
    .delete(t.reviews)
    .where(and(eq(t.reviews.workspaceId, workspaceId), eq(t.reviews.id, reviewId)))
    .returning({ id: t.reviews.id });
  return rows.length > 0;
}

// ---- finding actions ------------------------------------------------------

export async function getFinding(db: Db, findingId: string): Promise<FindingRow | undefined> {
  const [row] = await db.select().from(t.findings).where(eq(t.findings.id, findingId));
  return row;
}

/** Resolve workspace_id + pr_id for a finding (via review → pr). */
export async function findingContext(
  db: Db,
  findingId: string,
): Promise<{ finding: FindingRow; review: ReviewRow; pull: PullRow } | undefined> {
  const finding = await getFinding(db, findingId);
  if (!finding) return undefined;
  const review = await getReview(db, finding.reviewId);
  if (!review) return undefined;
  const [pull] = await db
    .select()
    .from(t.pullRequests)
    .where(eq(t.pullRequests.id, review.prId));
  if (!pull) return undefined;
  return { finding, review, pull };
}

export async function setFindingAccepted(
  db: Db,
  findingId: string,
  at: Date | null,
): Promise<FindingRow | undefined> {
  const [row] = await db
    .update(t.findings)
    .set({ acceptedAt: at, dismissedAt: null })
    .where(eq(t.findings.id, findingId))
    .returning();
  return row;
}

export async function setFindingDismissed(
  db: Db,
  findingId: string,
  at: Date | null,
): Promise<FindingRow | undefined> {
  const [row] = await db
    .update(t.findings)
    .set({ dismissedAt: at, acceptedAt: null })
    .where(eq(t.findings.id, findingId))
    .returning();
  return row;
}

export interface PrListSummary {
  score: number | null;
  /** Sum of cost_usd over successful runs (null when no successful run has a cost). */
  costUsd: number | null;
  /** Successful runs whose cost is unknown (not in costUsd). */
  costUnknownRuns: number;
  /** Non-dismissed findings of the latest review, by severity. */
  findings: PrFindingCounts | null;
  /** Up to PR_LIST_FINDINGS_PREVIEW of them, most severe first. */
  latestFindings: PrFindingPreview[] | null;
}

const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

/**
 * Everything the PR list shows per PR, in THREE queries (no per-row queries),
 * all workspace-scoped:
 *  - latest review (kind 'review') → score + its non-dismissed findings,
 *  - TOTAL cost of all successful (status 'done') runs of the PR.
 */
export async function prListSummaries(
  db: Db,
  workspaceId: string,
  prIds: string[],
): Promise<Map<string, PrListSummary>> {
  const out = new Map<string, PrListSummary>();
  if (prIds.length === 0) return out;

  const reviewRows = await db
    .select({ id: t.reviews.id, prId: t.reviews.prId, score: t.reviews.score })
    .from(t.reviews)
    .where(
      and(
        eq(t.reviews.workspaceId, workspaceId),
        inArray(t.reviews.prId, prIds),
        eq(t.reviews.kind, 'review'),
      ),
    )
    .orderBy(desc(t.reviews.createdAt));
  const latestByPr = new Map<string, { id: string; score: number | null }>();
  for (const r of reviewRows) if (!latestByPr.has(r.prId)) latestByPr.set(r.prId, r);

  const costRows = await db
    .select({
      prId: t.agentRuns.prId,
      total: sql<number | null>`sum(${t.agentRuns.costUsd})`,
      unknown: count(sql`case when ${t.agentRuns.costUsd} is null then 1 end`),
    })
    .from(t.agentRuns)
    .where(
      and(
        eq(t.agentRuns.workspaceId, workspaceId),
        inArray(t.agentRuns.prId, prIds),
        eq(t.agentRuns.status, 'done'),
      ),
    )
    .groupBy(t.agentRuns.prId);
  const costByPr = new Map(costRows.map((c) => [c.prId, c]));

  const latestIds = [...latestByPr.values()].map((r) => r.id);
  const findingRows = latestIds.length
    ? await db
        .select({
          reviewId: t.findings.reviewId,
          severity: t.findings.severity,
          title: t.findings.title,
          file: t.findings.file,
          startLine: t.findings.startLine,
          category: t.findings.category,
          confidence: t.findings.confidence,
        })
        .from(t.findings)
        .where(and(inArray(t.findings.reviewId, latestIds), isNull(t.findings.dismissedAt)))
    : [];
  const findingsByReview = new Map<string, typeof findingRows>();
  for (const f of findingRows) {
    const list = findingsByReview.get(f.reviewId) ?? [];
    list.push(f);
    findingsByReview.set(f.reviewId, list);
  }

  for (const prId of prIds) {
    const latest = latestByPr.get(prId);
    const cost = costByPr.get(prId);
    const fs = latest ? (findingsByReview.get(latest.id) ?? []) : [];
    const counts: PrFindingCounts = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
    for (const f of fs) if (f.severity in counts) counts[f.severity as keyof PrFindingCounts] += 1;
    const previews = [...fs]
      .sort(
        (a, b) =>
          (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) ||
          (b.confidence ?? 0) - (a.confidence ?? 0),
      )
      .slice(0, PR_LIST_FINDINGS_PREVIEW)
      .map((f) => ({
        severity: f.severity as PrFindingPreview['severity'],
        title: f.title,
        file: f.file,
        start_line: f.startLine,
        category: f.category,
        confidence: f.confidence,
      }));
    out.set(prId, {
      score: latest ? latest.score : null,
      costUsd: cost && cost.total != null ? Number(cost.total) : null,
      costUnknownRuns: cost ? Number(cost.unknown) : 0,
      findings: latest ? counts : null,
      latestFindings: latest ? previews : null,
    });
  }
  return out;
}
