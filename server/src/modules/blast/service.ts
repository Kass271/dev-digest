import type { BlastResponse } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import type { RepoIntel } from '../repo-intel/types.js';
import { buildBlastResponse } from './helpers.js';

/** Narrow port: ReviewRepository satisfies it structurally (built in the container). */
export interface BlastSource {
  getPull(workspaceId: string, prId: string): Promise<{ id: string; repoId: string } | undefined>;
  getPrFiles(prId: string): Promise<{ path: string }[]>;
}

export class BlastService {
  constructor(
    private source: BlastSource,
    private repoIntel: Pick<RepoIntel, 'getBlastRadius'>,
  ) {}

  /**
   * Blast radius of a PR's changed files. The repo-intel facade is
   * tenant-agnostic, so ownership is checked here first (404 outside the
   * workspace). Exactly one facade call per request.
   */
  async forPull(workspaceId: string, prId: string): Promise<BlastResponse> {
    const pr = await this.source.getPull(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const files = await this.source.getPrFiles(prId);
    const paths = [...new Set(files.map((f) => f.path))].sort();
    const result = await this.repoIntel.getBlastRadius(pr.repoId, paths);
    return buildBlastResponse(result);
  }
}
