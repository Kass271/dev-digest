import type { RepoFile } from '@devdigest/shared';

/** Max raw bytes of a file whose content we hand back. Larger files come back with `size` only. */
export const MAX_FILE_BYTES = 100_000;
/** Hard safety cap: above this (GitHub itself omits content over 1 MB) a file is not returned at all. */
export const HARD_FILE_CAP_BYTES = 1_000_000;

/**
 * Map a GitHub contents API payload to a `RepoFile`. Pure.
 * Returns null for anything that is not a small, text, base64-encoded file:
 * directories/arrays, symlinks/submodules, files above the hard cap, empty content
 * (GitHub omits content over 1 MB) or NUL bytes (binary). A file above `maxBytes` but
 * within the hard cap is returned with its `size` and EMPTY content: the size POLICY
 * (e.g. "doc too large") belongs to the caller, not the adapter.
 */
export function toRepoFile(
  data: unknown,
  maxBytes: number = MAX_FILE_BYTES,
  hardCap: number = HARD_FILE_CAP_BYTES,
): RepoFile | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  if (d.type !== 'file') return null;
  if (typeof d.size !== 'number' || d.size > hardCap) return null;
  if (typeof d.path !== 'string' || typeof d.sha !== 'string') return null;
  if (d.size > maxBytes) return { path: d.path, content: '', size: d.size, sha: d.sha };
  if (typeof d.content !== 'string' || d.content.length === 0) return null;
  if (d.encoding !== undefined && d.encoding !== 'base64') return null;
  const buf = Buffer.from(d.content, 'base64');
  if (buf.length > maxBytes) return null;
  if (buf.includes(0)) return null;
  return { path: d.path, content: buf.toString('utf8'), size: d.size, sha: d.sha };
}

/** True when `path` is a plain repo-relative path (no `..` segment, not absolute, not `~`). */
export function isSafeRepoPath(path: string): boolean {
  if (path.length === 0 || path.startsWith('/') || path.startsWith('~') || path.includes('\0')) {
    return false;
  }
  return !path.split(/[\\/]/).some((seg) => seg === '..');
}
