import { and, asc, eq } from 'drizzle-orm';
import { PrIntentRecord } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { FinalizedIntent } from './helpers.js';

/**
 * Intent data-access. Owns `pr_intent` (the single owner) and reads the PR
 * context needed to derive it. NO business rules here: cache-hit, stale and
 * confidence decisions live in the service / helpers. `pr_intent` has no
 * `workspace_id`, so every method (reads and writes, incl. `upsert`) checks
 * ownership through `pull_requests.workspace_id`.
 */

export interface StoredIntent {
  record: PrIntentRecord;
  inputHash: string;
}

export interface IntentUpsert extends FinalizedIntent {
  inputHash: string;
  headSha: string | null;
  provider: string | null;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  derivedAt: Date;
}

export interface PullContext {
  pull: {
    id: string;
    number: number;
    title: string;
    branch: string;
    headSha: string;
    body: string | null;
  };
  repo: { owner: string; name: string; fullName: string };
  commits: string[];
  files: { path: string; additions: number; deletions: number }[];
}

/** What the service needs from storage (lets unit tests inject a fake). */
export interface IntentStore {
  /** Undefined when the PR is not in the workspace. */
  get(
    workspaceId: string,
    prId: string,
  ): Promise<{ headSha: string; stored: StoredIntent | null } | undefined>;
  /** No-op when the PR is not in the workspace. */
  upsert(workspaceId: string, prId: string, values: IntentUpsert): Promise<void>;
  setHeadSha(workspaceId: string, prId: string, headSha: string): Promise<void>;
  loadPullContext(workspaceId: string, prId: string): Promise<PullContext | undefined>;
  setPullBody(workspaceId: string, prId: string, body: string | null): Promise<void>;
}

export class IntentRepository implements IntentStore {
  constructor(private db: Db) {}

  async get(workspaceId: string, prId: string) {
    const [pull] = await this.db
      .select({ headSha: t.pullRequests.headSha })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!pull) return undefined;
    const [row] = await this.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
    if (!row) return { headSha: pull.headSha, stored: null };
    // JSONB is untrusted on read: an unparsable row is treated as "no intent" (re-derivable).
    const parsed = PrIntentRecord.safeParse({
      pr_id: row.prId,
      intent: row.intent,
      in_scope: row.inScope,
      out_of_scope: row.outOfScope,
      type: row.type,
      acceptance: row.acceptance,
      evidence: row.evidence,
      sources: row.sources,
      unresolved_refs: row.unresolvedRefs,
      confidence: row.confidence,
      confidence_level: row.confidenceLevel,
      head_sha: row.headSha,
      provider: row.provider,
      model: row.model,
      tokens_in: row.tokensIn,
      tokens_out: row.tokensOut,
      cost_usd: row.costUsd,
      derived_at: row.derivedAt.toISOString(),
    });
    return {
      headSha: pull.headSha,
      stored: parsed.success ? { record: parsed.data, inputHash: row.inputHash } : null,
    };
  }

  async upsert(workspaceId: string, prId: string, v: IntentUpsert): Promise<void> {
    const [owned] = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!owned) return;
    const values = {
      intent: v.intent,
      inScope: v.in_scope,
      outOfScope: v.out_of_scope,
      type: v.type,
      acceptance: v.acceptance,
      evidence: v.evidence,
      sources: v.sources,
      unresolvedRefs: v.unresolved_refs,
      confidence: v.confidence,
      confidenceLevel: v.confidence_level,
      inputHash: v.inputHash,
      headSha: v.headSha,
      provider: v.provider,
      model: v.model,
      tokensIn: v.tokensIn,
      tokensOut: v.tokensOut,
      costUsd: v.costUsd,
      derivedAt: v.derivedAt,
    };
    await this.db
      .insert(t.prIntent)
      .values({ prId, ...values })
      .onConflictDoUpdate({ target: t.prIntent.prId, set: values });
  }

  async setHeadSha(workspaceId: string, prId: string, headSha: string): Promise<void> {
    const owned = await this.get(workspaceId, prId);
    if (!owned) return;
    await this.db.update(t.prIntent).set({ headSha }).where(eq(t.prIntent.prId, prId));
  }

  async loadPullContext(workspaceId: string, prId: string): Promise<PullContext | undefined> {
    const [row] = await this.db
      .select({ pull: t.pullRequests, repo: t.repos })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!row) return undefined;
    const commits = await this.db
      .select({ message: t.prCommits.message })
      .from(t.prCommits)
      .where(eq(t.prCommits.prId, prId))
      .orderBy(asc(t.prCommits.committedAt));
    const files = await this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
      })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId));
    return {
      pull: {
        id: row.pull.id,
        number: row.pull.number,
        title: row.pull.title,
        branch: row.pull.branch,
        headSha: row.pull.headSha,
        body: row.pull.body,
      },
      repo: { owner: row.repo.owner, name: row.repo.name, fullName: row.repo.fullName },
      commits: commits.map((c) => c.message),
      files,
    };
  }

  async setPullBody(workspaceId: string, prId: string, body: string | null): Promise<void> {
    await this.db
      .update(t.pullRequests)
      .set({ body })
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  }
}
