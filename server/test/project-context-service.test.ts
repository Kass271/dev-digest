import { describe, it, expect, vi } from 'vitest';
import { MockGitClient } from '../src/adapters/mocks.js';
import { ProjectContextService } from '../src/modules/project-context/service.js';
import type { ProjectContextDeps } from '../src/modules/project-context/service.js';
import { AppError } from '../src/platform/errors.js';

const WS = 'w1';
const REPO = 'r1';

interface Setup {
  files?: Record<string, number | null>;
  cloned?: boolean;
  agents?: Record<string, string[]>;
  skills?: Record<string, string[]>;
  links?: { agentId: string; skillId: string }[];
}

function setup(opts: Setup = {}) {
  const files = opts.files ?? { 'docs/a.md': 1200, 'docs/b.md': 800, 'docs/huge.md': null };
  const agents = new Map(Object.entries(opts.agents ?? {}));
  const skills = new Map(Object.entries(opts.skills ?? {}));
  const rows = (m: Map<string, string[]>) =>
    [...m].flatMap(([targetId, paths]) => paths.map((path) => ({ targetId, path })));
  const repo: ProjectContextDeps['repo'] = {
    findRepo: async (ws, id) =>
      ws === WS && id === REPO
        ? { id, owner: 'o', name: 'n', clonePath: opts.cloned === false ? null : '/clone' }
        : undefined,
    findAgent: async (_ws, id) => (id === 'missing' ? undefined : { id, name: id }),
    findSkill: async (_ws, id) => ({ id, name: id, enabled: true }),
    agentAttachments: async () => rows(agents),
    skillAttachments: async () => rows(skills),
    agentAttachmentsForAgent: async (_ws, _repo, id) =>
      rows(agents).filter((r) => r.targetId === id),
    listAgents: async () =>
      [...new Set([...agents.keys(), ...(opts.links ?? []).map((l) => l.agentId)])].map((id) => ({
        id,
        name: id,
      })),
    skillsWithAttachments: async () => [...skills.keys()].map((id) => ({ id, name: id })),
    effectiveLinks: async () =>
      (opts.links ?? []).map((l) => ({ ...l, agentName: l.agentId, skillName: l.skillId })),
    replaceAgentAttachments: vi.fn(async (_ws, _repo, id, paths) => {
      if (paths.length) agents.set(id, paths);
      else agents.delete(id);
    }),
    replaceSkillAttachments: vi.fn(async (_ws, _repo, id, paths) => {
      if (paths.length) skills.set(id, paths);
      else skills.delete(id);
    }),
  };
  const read = vi.fn(async (_clone: string, rel: string) => {
    const size = files[rel];
    return size === null || size === undefined ? null : 'x'.repeat(size);
  });
  const version = vi.fn(async (_clone: string, rel: string) =>
    rel in files ? String(files[rel]) : null,
  );
  const git = new MockGitClient({ trackedFiles: [...Object.keys(files), 'src/x.ts'] });
  const cloneExists = vi.fn(async () => true);
  const service = new ProjectContextService({ repo, git, read, version, cloneExists });
  return { service, repo, read, version, git, cloneExists, files };
}

async function failure(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

describe('ProjectContextService documents', () => {
  it('lists tracked Markdown files with size, label and used-by count', async () => {
    const { service } = setup({ agents: { A: ['docs/a.md'] } });
    const list = await service.listDocuments(WS, REPO);
    expect(list.commit_sha).toBe('a1b2c3d4');
    expect(list.truncated).toBe(false);
    expect(list.documents).toEqual([
      { path: 'docs/a.md', chars: 1200, source: 'docs', used_by_agents: 1 },
      { path: 'docs/b.md', chars: 800, source: 'docs', used_by_agents: 0 },
      { path: 'docs/huge.md', chars: null, source: 'docs', used_by_agents: 0 },
    ]);
  });

  it('answers 404 for a foreign repo and 409 without a clone', async () => {
    expect((await failure(setup().service.listDocuments('w2', REPO))).statusCode).toBe(404);
    const { service } = setup({ cloned: false });
    expect((await failure(service.listDocuments(WS, REPO))).code).toBe('repo_not_cloned');
    expect((await failure(service.getDocument(WS, REPO, 'docs/a.md'))).statusCode).toBe(409);
  });

  it('treats a git failure as "not cloned" only when the clone is missing', async () => {
    const { service, git, cloneExists } = setup();
    vi.spyOn(git, 'listFiles').mockRejectedValue(new Error('index file corrupt'));
    const error = await failure(service.listDocuments(WS, REPO));
    expect(error.statusCode).toBe(502);
    expect(error.message).toBe('Could not read the repository clone');
    expect((error.cause as Error).message).toBe('index file corrupt');
    cloneExists.mockResolvedValue(false);
    expect((await failure(service.listDocuments(WS, REPO))).code).toBe('repo_not_cloned');
  });

  it('counts a file once per version, and again after it changes', async () => {
    const files = { 'docs/a.md': 1200 };
    const { service, read } = setup({ files });
    await service.listDocuments(WS, REPO);
    await service.listDocuments(WS, REPO);
    expect(read).toHaveBeenCalledTimes(1);

    files['docs/a.md'] = 900;
    const list = await service.listDocuments(WS, REPO);
    expect(list.documents[0]!.chars).toBe(900);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['../secret.md', 'invalid_path'],
    ['/etc/x.md', 'invalid_path'],
    ['src/x.ts', 'invalid_path'],
    ['docs/a\0.md', 'invalid_path'],
    ['docs/nope.md', 'document_not_found'],
  ])('rejects %j without reading a file', async (path, code) => {
    const { service, read } = setup();
    expect((await failure(service.getDocument(WS, REPO, path))).code).toBe(code);
    expect((await failure(service.saveAgent(WS, REPO, 'A', [path]))).statusCode).toBe(422);
    expect(read).not.toHaveBeenCalled();
  });

  it('returns a document, and 404 when it cannot be read', async () => {
    const { service } = setup();
    expect(await service.getDocument(WS, REPO, 'docs/b.md')).toEqual({
      path: 'docs/b.md',
      commit_sha: 'a1b2c3d4',
      chars: 800,
      text: 'x'.repeat(800),
    });
    expect((await failure(service.getDocument(WS, REPO, 'docs/huge.md'))).code).toBe(
      'document_not_found',
    );
  });
});

describe('ProjectContextService attachments', () => {
  it('reports rows with missing paths and effective sizes', async () => {
    const { service } = setup({
      agents: { A: ['docs/gone.md', 'docs/a.md'] },
      skills: { S: ['docs/a.md', 'docs/b.md'] },
      links: [{ agentId: 'A', skillId: 'S' }],
    });
    expect(await service.getAttachments(WS, REPO)).toEqual({
      commit_sha: 'a1b2c3d4',
      agents: [
        {
          agent_id: 'A',
          paths: ['docs/gone.md', 'docs/a.md'],
          missing_paths: ['docs/gone.md'],
          effective_chars: 2000,
          effective_count: 2,
        },
      ],
      skills: [
        { skill_id: 'S', paths: ['docs/a.md', 'docs/b.md'], missing_paths: [], chars: 2000 },
      ],
    });
  });

  it('without a clone: no sha, nothing missing, only an empty set can be saved', async () => {
    const { service, repo } = setup({ cloned: false, agents: { A: ['docs/a.md'] } });
    const all = await service.getAttachments(WS, REPO);
    expect(all.commit_sha).toBeNull();
    expect(all.agents[0]).toMatchObject({ missing_paths: [], effective_chars: 0 });
    expect((await failure(service.saveAgent(WS, REPO, 'A', ['docs/a.md']))).code).toBe(
      'repo_not_cloned',
    );
    expect(repo.replaceAgentAttachments).not.toHaveBeenCalled();
    expect(await service.saveAgent(WS, REPO, 'A', [])).toMatchObject({ paths: [] });
  });

  it('replaces the set and returns the row, keeping inherited size', async () => {
    const { service } = setup({
      agents: { A: ['docs/b.md'] },
      skills: { S: ['docs/b.md'] },
      links: [{ agentId: 'A', skillId: 'S' }],
    });
    expect(await service.saveAgent(WS, REPO, 'A', ['docs/a.md'])).toMatchObject({
      paths: ['docs/a.md'],
      effective_chars: 2000,
      effective_count: 2,
    });
    expect(await service.saveAgent(WS, REPO, 'A', [])).toMatchObject({
      paths: [],
      effective_chars: 800,
      effective_count: 1,
    });
  });

  it('answers 404 for an unknown agent', async () => {
    const { service } = setup();
    expect((await failure(service.saveAgent(WS, REPO, 'missing', []))).statusCode).toBe(404);
  });

  it.each([
    [['docs/a.md', 'docs/a.md', '../x.md'], 'invalid_path'],
    [['docs/nope.md', 'docs/nope.md'], 'duplicate_paths'],
    [['docs/huge.md', 'docs/nope.md'], 'unknown_document'],
    [['docs/huge.md', 'docs/big.md'], 'document_unreadable'],
    [['docs/big.md'], 'context_budget_exceeded'],
  ])('rejects %j with %s and stores nothing', async (paths, code) => {
    const { service, repo } = setup({ files: { 'docs/a.md': 1, 'docs/huge.md': null, 'docs/big.md': 60_001 } });
    const error = await failure(service.saveAgent(WS, REPO, 'A', paths));
    expect(error.code).toBe(code);
    expect(error.statusCode).toBe(422);
    expect(repo.replaceAgentAttachments).not.toHaveBeenCalled();
  });

  it('accepts exactly 60,000 characters', async () => {
    const { service } = setup({ files: { 'docs/max.md': 60_000 } });
    expect(await service.saveAgent(WS, REPO, 'A', ['docs/max.md'])).toMatchObject({
      effective_chars: 60_000,
    });
  });

  it('rejects a skill save that puts an agent over the limit (first by name)', async () => {
    const { service, repo } = setup({
      files: { 'docs/full.md': 59_000, 'docs/k.md': 1_001 },
      agents: { X: ['docs/full.md'], Y: ['docs/full.md'] },
      links: [
        { agentId: 'Y', skillId: 'S' },
        { agentId: 'X', skillId: 'S' },
      ],
    });
    const error = await failure(service.saveSkill(WS, REPO, 'S', ['docs/k.md']));
    expect(error.code).toBe('context_budget_exceeded');
    expect(error.details).toEqual({
      agent_id: 'X',
      agent_name: 'X',
      chars: 60_001,
      limit: 60_000,
    });
    expect(repo.replaceSkillAttachments).not.toHaveBeenCalled();
  });

  it('checks an unused skill on its own set (agent_id null)', async () => {
    const { service } = setup({ files: { 'docs/big.md': 60_001 } });
    const error = await failure(service.saveSkill(WS, REPO, 'S', ['docs/big.md']));
    expect(error.details).toEqual({
      agent_id: null,
      agent_name: null,
      chars: 60_001,
      limit: 60_000,
    });
  });
});

describe('ProjectContextService.resolveForRun', () => {
  const repo = { id: REPO, owner: 'o', name: 'n', clonePath: '/clone' };
  const attached = {
    agents: { A: ['docs/gone.md', 'docs/a.md'] },
    skills: { S: ['docs/a.md', 'docs/b.md'], T: ['docs/huge.md'] },
  };

  it('returns readable documents in effective order and skips missing ones', async () => {
    const { service } = setup(attached);
    const result = await service.resolveForRun(WS, repo, 'A', [{ id: 'S', name: 'rubric' }]);
    expect(result.commitSha).toBe('a1b2c3d4');
    expect(result.docs.map(({ text, ...doc }) => ({ ...doc, chars: text.length }))).toEqual([
      { path: 'docs/a.md', viaAgent: true, viaSkills: ['rubric'], chars: 1200 },
      { path: 'docs/b.md', viaAgent: false, viaSkills: ['rubric'], chars: 800 },
    ]);
    expect(result.skipped).toEqual([{ path: 'docs/gone.md', reason: 'missing' }]);
  });

  it('skips everything as not_cloned without a clone', async () => {
    const { service } = setup(attached);
    const result = await service.resolveForRun(WS, { ...repo, clonePath: null }, 'A', []);
    expect(result).toEqual({
      commitSha: null,
      docs: [],
      skipped: [
        { path: 'docs/gone.md', reason: 'not_cloned' },
        { path: 'docs/a.md', reason: 'not_cloned' },
      ],
    });
  });

  it('is empty when nothing is attached', async () => {
    const { service } = setup();
    expect(await service.resolveForRun(WS, repo, 'A', [])).toEqual({
      commitSha: null,
      docs: [],
      skipped: [],
    });
  });
});

describe('ProjectContextService.resolveForBrief', () => {
  const repo = { id: REPO, owner: 'o', name: 'n', clonePath: '/clone' };
  const attached = {
    agents: { A: ['docs/b.md', 'docs/gone.md'] },
    skills: { S: ['docs/a.md'], U: ['docs/huge.md', 'docs/b.md'] },
    links: [{ agentId: 'A', skillId: 'S' }],
  };

  it('reads every attached document once, in brief order, and skips unreadable ones', async () => {
    const { service } = setup(attached);
    const result = await service.resolveForBrief(WS, repo);
    expect(result.commitSha).toBe('a1b2c3d4');
    expect(result.docs.map((doc) => doc.path)).toEqual(['docs/b.md', 'docs/a.md']);
    expect(result.skipped).toEqual([
      { path: 'docs/gone.md', reason: 'missing' },
      { path: 'docs/huge.md', reason: 'missing' },
    ]);
  });

  it('has no documents without a clone, and is empty when nothing is attached', async () => {
    const noClone = await setup(attached).service.resolveForBrief(WS, {
      ...repo,
      clonePath: null,
    });
    expect(noClone.docs).toEqual([]);
    expect(noClone.skipped.map((s) => s.reason)).toEqual(Array(4).fill('not_cloned'));
    expect(await setup().service.resolveForBrief(WS, repo)).toEqual({
      commitSha: null,
      docs: [],
      skipped: [],
    });
  });
});
