import type { SmartDiffResponse } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { buildSmartDiff, latestReviewFindings } from './helpers.js';

/** Narrow port: ReviewRepository satisfies it structurally (built in the container). */
export interface SmartDiffSource {
  getPull(workspaceId: string, prId: string): Promise<{ id: string } | undefined>;
  getPrFiles(prId: string): Promise<{ path: string; additions: number; deletions: number }[]>;
  reviewsForPull(prId: string): Promise<
    {
      review: { kind: string };
      findings: { file: string; startLine: number; dismissedAt: Date | null }[];
    }[]
  >;
}

export class SmartDiffService {
  constructor(private source: SmartDiffSource) {}

  /** Role-grouped files of a PR with the latest review's finding lines. 404 outside the workspace. */
  async forPull(workspaceId: string, prId: string): Promise<SmartDiffResponse> {
    const pr = await this.source.getPull(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const [files, reviews] = await Promise.all([
      this.source.getPrFiles(prId),
      this.source.reviewsForPull(prId),
    ]);
    return buildSmartDiff(files, latestReviewFindings(reviews));
  }
}
