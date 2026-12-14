import { open, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';

/** Upper bound for a single file read off a checkout (sources, configs, docs). */
export const MAX_CHECKOUT_FILE_BYTES = 2 * 1024 * 1024;

/**
 * Read a repository-relative file from a clone, or `null` when it can't be
 * read safely. A cloned repo is untrusted input — it can commit a symlink such
 * as `src/config.ts -> ../../../.env` that a plain `readFile(join(clone, rel))`
 * follows straight out of the checkout and into prompts, traces and the index.
 * Here the path must resolve (after symlinks) inside the clone, be a regular
 * file, and be at most `maxBytes`.
 *
 * Returns `null` for every refusal (escape, missing, directory, too big,
 * unreadable) — callers treat "no content" as "skip this file".
 */
export async function readContainedFile(
  cloneRoot: string,
  rel: string,
  opts: { maxBytes?: number } = {},
): Promise<string | null> {
  const maxBytes = opts.maxBytes ?? MAX_CHECKOUT_FILE_BYTES;
  try {
    const real = await resolveContained(cloneRoot, rel);
    if (real === null) return null;
    const info = await stat(real);
    if (!info.isFile() || info.size > maxBytes) return null;
    return await readFile(real, 'utf8');
  } catch {
    return null;
  }
}

/**
 * A token that changes when the file behind `rel` changes (target, size or
 * times), without reading it. Same containment rules as `readContainedFile`;
 * `null` for every refusal.
 */
export async function containedFileVersion(cloneRoot: string, rel: string): Promise<string | null> {
  try {
    const real = await resolveContained(cloneRoot, rel);
    if (real === null) return null;
    const info = await stat(real);
    if (!info.isFile()) return null;
    return `${real}\0${info.size}\0${info.mtimeMs}\0${info.ctimeMs}`;
  } catch {
    return null;
  }
}

/**
 * The realpath of `rel` when it stays strictly inside the clone, `null` for an
 * empty, absolute or NUL path or an escape. Throws when the path is missing.
 */
async function resolveContained(cloneRoot: string, rel: string): Promise<string | null> {
  if (!rel || isAbsolute(rel) || rel.includes('\0')) return null;
  const realRoot = await realpath(cloneRoot);
  const real = await realpath(resolve(realRoot, rel));
  if (real === realRoot || !real.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep)) {
    return null;
  }
  return real;
}

/** Longest UTF-8 encoding of one character, so `maxChars * 4` bytes always suffice. */
const MAX_BYTES_PER_CHAR = 4;

/**
 * The first `maxChars` characters of a file in the clone, without ever reading
 * the whole file: an oversize file is cut, not refused. Same containment rules
 * as `readContainedFile`, and symlinks are refused too: the content goes to a
 * model, and a link such as `README.md -> .env` stays inside the clone.
 * `null` for every refusal.
 */
export async function readContainedHead(
  cloneRoot: string,
  rel: string,
  maxChars: number,
): Promise<string | null> {
  try {
    const real = await resolveContained(cloneRoot, rel);
    // A realpath other than the plain path means a link was followed.
    if (real === null || real !== resolve(await realpath(cloneRoot), rel)) return null;
    // `stat` before `open`: opening a FIFO would block.
    if (!(await stat(real)).isFile()) return null;
    const handle = await open(real, 'r');
    try {
      const buffer = Buffer.alloc(maxChars * MAX_BYTES_PER_CHAR);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
        if (bytesRead === 0) break;
        length += bytesRead;
      }
      return buffer.toString('utf8', 0, length).slice(0, maxChars);
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

/** Whether `rel` names a file or a folder inside the clone (never the root itself). */
export async function containedPathKind(
  cloneRoot: string,
  rel: string,
): Promise<'file' | 'dir' | null> {
  try {
    const real = await resolveContained(cloneRoot, rel);
    if (real === null) return null;
    const info = await stat(real);
    // `resolve` drops a trailing `/`, which only a folder may carry.
    if (info.isFile()) return /\/\.?$/.test(rel) ? null : 'file';
    return info.isDirectory() ? 'dir' : null;
  } catch {
    return null;
  }
}

/** Entry names of the clone's root folder, `[]` when it can't be read. */
export async function listContainedRootNames(cloneRoot: string): Promise<string[]> {
  try {
    return await readdir(await realpath(cloneRoot));
  } catch {
    return [];
  }
}
