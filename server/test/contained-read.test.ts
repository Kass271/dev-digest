import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  containedPathKind,
  listContainedRootNames,
  readContainedFile,
  containedFileVersion,
  readContainedHead,
} from '../src/platform/contained-read.js';
import { parseChangedFiles } from '../src/adapters/astgrep/index.js';

/**
 * S6 — a cloned repo is untrusted: a committed symlink must never let a read
 * escape the clone (into ~/.devdigest/secrets.json, .env, …).
 */
describe('readContainedFile', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src'), { recursive: true });
    // Parseable TS, so a leaked read would surface as an extra symbol.
    await writeFile(join(base, 'secret.env'), 'export function leakedSecret() { return 1; }\n');
    await writeFile(join(clone, 'src', 'ok.ts'), 'export const ok = 1;\n');
    await symlink(join(base, 'secret.env'), join(clone, 'src', 'evil.ts'));
    await symlink('ok.ts', join(clone, 'src', 'alias.ts'));
    await writeFile(join(clone, 'big.txt'), 'x'.repeat(64));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reads a regular file inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/ok.ts')).toBe('export const ok = 1;\n');
  });

  it('follows a symlink that stays inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/alias.ts')).toBe('export const ok = 1;\n');
  });

  it('versions a file by content changes and refuses what it would not read', async () => {
    await writeFile(join(clone, 'v.md'), 'one');
    const before = await containedFileVersion(clone, 'v.md');
    expect(await containedFileVersion(clone, 'v.md')).toBe(before);
    await writeFile(join(clone, 'v.md'), 'three');
    expect(await containedFileVersion(clone, 'v.md')).not.toBe(before);
    expect(await containedFileVersion(clone, 'src/evil.ts')).toBeNull();
    expect(await containedFileVersion(clone, 'src')).toBeNull();
    expect(await containedFileVersion(clone, 'missing.ts')).toBeNull();
  });

  it('refuses a symlink pointing outside the clone', async () => {
    expect(await readContainedFile(clone, 'src/evil.ts')).toBeNull();
  });

  it('refuses ../ traversal, absolute paths, directories and oversize files', async () => {
    expect(await readContainedFile(clone, '../secret.env')).toBeNull();
    expect(await readContainedFile(clone, join(base, 'secret.env'))).toBeNull();
    expect(await readContainedFile(clone, 'src')).toBeNull();
    expect(await readContainedFile(clone, 'big.txt', { maxBytes: 10 })).toBeNull();
    expect(await readContainedFile(clone, 'missing.ts')).toBeNull();
  });

  it('the diff-scoped ast-grep parse skips an escaping symlink', async () => {
    const both = await parseChangedFiles(clone, ['src/ok.ts', 'src/evil.ts']);
    const okOnly = await parseChangedFiles(clone, ['src/ok.ts']);
    expect(both.symbols).toEqual(okOnly.symbols);
    expect(JSON.stringify(both)).not.toContain('leakedSecret');
  });
});

describe('contained head reads, path kinds and root names', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-head-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src', 'api'), { recursive: true });
    await writeFile(join(base, 'secret.env'), 'SECRET=1\n');
    await writeFile(join(clone, 'README.md'), 'r'.repeat(1_000_000));
    await writeFile(join(clone, 'uni.md'), '€'.repeat(100));
    await symlink(join(base, 'secret.env'), join(clone, 'evil.md'));
    await symlink(base, join(clone, 'outside'));
    await writeFile(join(clone, 'src', '.env'), 'SECRET=2\n');
    await writeFile(join(clone, 'src', 'api', 'ok.md'), 'ok\n');
    await symlink('.env', join(clone, 'src', 'readme-link.md'));
    await symlink('api', join(clone, 'src', 'api-link'));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('cuts a 1,000,000-char one-line file to exactly maxChars', async () => {
    expect(await readContainedHead(clone, 'README.md', 6000)).toBe('r'.repeat(6000));
    expect(await readContainedHead(clone, 'uni.md', 10)).toBe('€'.repeat(10));
    expect(await readContainedHead(clone, 'uni.md', 500)).toBe('€'.repeat(100));
  });

  it('refuses escapes, absolute and NUL paths, folders and missing files', async () => {
    for (const rel of ['', 'evil.md', 'outside/secret.env', '../secret.env', join(base, 'secret.env'), 'a\0b', 'src', 'nope']) {
      expect(await readContainedHead(clone, rel, 100), rel).toBeNull();
    }
  });

  it('refuses a symlink even when its target stays inside the clone (EC-24)', async () => {
    expect(await readContainedHead(clone, 'src/readme-link.md', 100)).toBeNull();
    expect(await readContainedHead(clone, 'src/api-link/ok.md', 100)).toBeNull();
    expect(await readContainedHead(clone, 'src/api/ok.md', 100)).toBe('ok\n');
    expect(await readContainedFile(clone, 'src/readme-link.md')).toBe('SECRET=2\n');
  });

  it('does not take a file path with a trailing slash for a file', async () => {
    expect(await containedPathKind(clone, 'README.md/')).toBeNull();
    expect(await containedPathKind(clone, 'README.md/.')).toBeNull();
  });

  it('tells a file from a folder and returns null otherwise', async () => {
    expect(await containedPathKind(clone, 'README.md')).toBe('file');
    expect(await containedPathKind(clone, 'src/api/')).toBe('dir');
    expect(await containedPathKind(clone, 'src/api')).toBe('dir');
    for (const rel of ['.', 'evil.md', 'outside', '..', '../secret.env', clone, 'a\0b', 'src/nope.ts']) {
      expect(await containedPathKind(clone, rel), rel).toBeNull();
    }
  });

  it('lists the root names, or [] for an unreadable root', async () => {
    expect((await listContainedRootNames(clone)).sort()).toEqual([
      'README.md',
      'evil.md',
      'outside',
      'src',
      'uni.md',
    ]);
    expect(await listContainedRootNames(join(base, 'missing'))).toEqual([]);
  });
});
