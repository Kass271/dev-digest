import { describe, it, expect } from 'vitest';
import { toRepoFile, isSafeRepoPath } from '../src/adapters/github/contents.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64');
const file = (over: Record<string, unknown> = {}) => ({
  type: 'file', path: 'docs/plan.md', sha: 'abc', size: 5, encoding: 'base64', content: b64('hello'), ...over,
});

describe('toRepoFile', () => {
  it('decodes a base64 text file', () => {
    expect(toRepoFile(file())).toEqual({ path: 'docs/plan.md', content: 'hello', size: 5, sha: 'abc' });
  });
  it('decodes content that GitHub wraps with newlines', () => {
    const wrapped = b64('hello world').replace(/(.{4})/g, '$1\n');
    expect(toRepoFile(file({ content: wrapped }))?.content).toBe('hello world');
  });
  it('returns null for directories, symlinks and other non-files', () => {
    expect(toRepoFile([file()])).toBeNull();
    expect(toRepoFile(file({ type: 'dir' }))).toBeNull();
    expect(toRepoFile(file({ type: 'symlink' }))).toBeNull();
    expect(toRepoFile(null)).toBeNull();
  });
  it('returns null when over the hard cap or when GitHub omitted the content', () => {
    expect(toRepoFile(file({ size: 1001 }), 100, 1000)).toBeNull();
    expect(toRepoFile(file({ content: '' }))).toBeNull();
  });
  it('returns an oversize file (above the content limit, below the hard cap) with its size and empty content', () => {
    expect(toRepoFile(file({ size: 101 }), 100)).toEqual({ path: 'docs/plan.md', content: '', size: 101, sha: 'abc' });
  });
  it('returns null for binary content (NUL byte)', () => {
    expect(toRepoFile(file({ content: b64(Buffer.from([104, 0, 105])) }))).toBeNull();
  });
});

describe('isSafeRepoPath', () => {
  it('rejects traversal, absolute and home paths', () => {
    expect(isSafeRepoPath('docs/plan.md')).toBe(true);
    expect(isSafeRepoPath('../etc/passwd')).toBe(false);
    expect(isSafeRepoPath('a/../../b.md')).toBe(false);
    expect(isSafeRepoPath('/etc/passwd')).toBe(false);
    expect(isSafeRepoPath('~/x.md')).toBe(false);
    expect(isSafeRepoPath('')).toBe(false);
  });
});

describe('MockGitHubClient.getFileContent', () => {
  it('serves configured files, records requests, null otherwise', async () => {
    const gh = new MockGitHubClient({ files: { 'docs/plan.md': '# plan' } });
    const repo = { owner: 'o', name: 'r' };
    expect((await gh.getFileContent(repo, 'docs/plan.md', 'sha1'))?.content).toBe('# plan');
    expect(await gh.getFileContent(repo, 'nope.md', 'sha1')).toBeNull();
    expect(gh.fileRequests).toEqual([
      { path: 'docs/plan.md', ref: 'sha1' },
      { path: 'nope.md', ref: 'sha1' },
    ]);
  });
});
