import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';
import { MockGitClient } from '../src/adapters/mocks.js';

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

const repo = { owner: 'acme', name: 'docs' };
let work: string;

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-git-list-'));
  const dir = join(work, repo.owner, repo.name);
  await mkdir(join(dir, 'docs'), { recursive: true });
  await mkdir(join(dir, 'src'));
  await mkdir(join(dir, 'tmp'));
  run(dir, 'init', '-q', '-b', 'main');
  run(dir, 'config', 'user.email', 't@example.com');
  run(dir, 'config', 'user.name', 't');
  run(dir, 'config', 'core.symlinks', 'true');
  run(dir, 'config', 'commit.gpgsign', 'false');
  await writeFile(join(dir, 'a.md'), 'a\n');
  await writeFile(join(dir, 'docs', 'b.MD'), 'b\n');
  await writeFile(join(dir, 'src', 'x.ts'), 'export {};\n');
  await symlink('../../.env', join(dir, 'docs', 'link.md'));
  run(dir, 'add', '.');
  run(dir, 'commit', '-q', '-m', 'init');
  await writeFile(join(dir, 'tmp', 'n.md'), 'untracked\n');
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.listFiles', () => {
  it('lists tracked regular files only, without symlinks or untracked files', async () => {
    const files = await new SimpleGitClient(work).listFiles(repo);
    expect(files.sort()).toEqual(['a.md', 'docs/b.MD', 'src/x.ts']);
  });
});

describe('MockGitClient.listFiles', () => {
  it('returns the configured tracked files, or none', async () => {
    expect(await new MockGitClient({ trackedFiles: ['a.md'] }).listFiles()).toEqual(['a.md']);
    expect(await new MockGitClient().listFiles()).toEqual([]);
  });
});
