import type { RepoFile } from '@devdigest/shared';

/**
 * Hard safety cap: above this (GitHub itself omits content over 1 MB) a file is
 * not returned at all. This is the ONLY size limit in the adapter: any domain
 * limit (e.g. the intent layer's MAX_DOC_RAW_BYTES) is applied by the caller on
 * `size`, so raising it never yields docs with silently empty content.
 */
export const HARD_FILE_CAP_BYTES = 1_000_000;

/**
 * Map a GitHub contents API payload to a `RepoFile`. Pure.
 * Returns null for anything that is not a small, text, base64-encoded file:
 * directories/arrays, symlinks/submodules, files above the hard cap, empty content
 * (GitHub omits content over 1 MB) or NUL bytes (binary). `maxBytes` defaults to the
 * hard cap; a caller passing a smaller `maxBytes` gets files above it with `size` and
 * EMPTY content. The size POLICY (e.g. "doc too large") belongs to the caller.
 */
export function toRepoFile(
  data: unknown,
  maxBytes: number = HARD_FILE_CAP_BYTES,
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
