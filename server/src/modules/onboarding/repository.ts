import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

/** The stored tour of one repository, unparsed (the service owns the contract). */
export interface StoredTour {
  json: unknown;
  generatedAt: Date;
}

export interface OnboardingStore {
  get(workspaceId: string, repoId: string): Promise<StoredTour | null>;
  /** False when the workspace has no such repository; nothing is written then. */
  upsert(workspaceId: string, repoId: string, json: unknown, generatedAt: Date): Promise<boolean>;
}

/** One tour per repository. `onboarding` has no `workspace_id`, so tenancy goes through `repos`. */
export class OnboardingRepository implements OnboardingStore {
  constructor(private db: Db) {}

  async get(workspaceId: string, repoId: string): Promise<StoredTour | null> {
    const [row] = await this.db
      .select({ json: t.onboarding.json, generatedAt: t.onboarding.generatedAt })
      .from(t.onboarding)
      .innerJoin(t.repos, eq(t.repos.id, t.onboarding.repoId))
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.onboarding.repoId, repoId)));
    return row ?? null;
  }

  async upsert(
    workspaceId: string,
    repoId: string,
    json: unknown,
    generatedAt: Date,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [repo] = await tx
        .select({ id: t.repos.id })
        .from(t.repos)
        .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
      if (!repo) return false;
      await tx
        .insert(t.onboarding)
        .values({ repoId, json, generatedAt })
        .onConflictDoUpdate({ target: t.onboarding.repoId, set: { json, generatedAt } });
      return true;
    });
  }
}
