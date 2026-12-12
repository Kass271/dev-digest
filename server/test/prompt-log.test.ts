import { describe, it, expect } from 'vitest';
import { Writable } from 'node:stream';
import Fastify from 'fastify';
import type { PromptSectionInfo } from '@devdigest/reviewer-core';
import { loadConfig } from '../src/platform/config.js';
import { buildApp, LOG_REDACT_PATHS } from '../src/app.js';
import { sizeSection as sizedSection } from '@devdigest/reviewer-core';
import { logPrompt } from '../src/platform/prompt-log.js';
import { RunLogger } from '../src/platform/run-logger.js';
import { RunBus } from '../src/platform/sse.js';
import { buildIntentPrompt } from '../src/modules/intent/prompt.js';
import { normalizeInputs } from '../src/modules/intent/helpers.js';

const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;

describe('config.promptLogVerbose', () => {
  it.each([
    ['production', false],
    ['test', false],
    ['development', true],
  ])('PROMPT_LOG_VERBOSE=true with NODE_ENV=%s -> %s', (nodeEnv, expected) => {
    const c = loadConfig(env({ NODE_ENV: nodeEnv, PROMPT_LOG_VERBOSE: 'true' }));
    expect(c.promptLogVerbose).toBe(expected);
    expect(c.promptLogVerboseIgnored).toBe(!expected);
  });
  it('unset NODE_ENV (zod default is development) does NOT enable verbose and flags the ignore', () => {
    const c = loadConfig(env({ PROMPT_LOG_VERBOSE: 'true' }));
    expect(c.promptLogVerbose).toBe(false);
    expect(c.promptLogVerboseIgnored).toBe(true);
  });
  it('is false when the flag is unset', () => {
    const c = loadConfig(env({ NODE_ENV: 'development' }));
    expect(c.promptLogVerbose).toBe(false);
    expect(c.promptLogVerboseIgnored).toBe(false);
  });
});

function capture(level = 'debug') {
  const lines: Record<string, any>[] = [];
  const stream = new Writable({
    write(chunk, _e, cb) {
      lines.push(JSON.parse(chunk.toString()));
      cb();
    },
  });
  const log = Fastify({ logger: { level, redact: { paths: LOG_REDACT_PATHS, remove: true }, stream } }).log;
  return { lines, log };
}

describe('logPrompt', () => {
  const sections: PromptSectionInfo[] = [
    sizedSection('system', 'builtin', 'abcd', false),
    sizedSection('diff', 'git_diff', 'x'.repeat(40), true),
  ];

  it('emits the exact key set, totals and no content', () => {
    const { lines, log } = capture();
    logPrompt(log.child({ reqId: 'req-1' }) as never, {
      feature: 'conventions', provider: 'openai', model: 'm', correlationId: 'req-1', sessionId: 's', sections,
    });
    expect(Object.keys(lines[0]!).filter((k) => !['level', 'time', 'pid', 'hostname'].includes(k)).sort()).toEqual(
      ['correlationId', 'event', 'feature', 'model', 'msg', 'provider', 'reqId', 'sections', 'sessionId', 'totalChars', 'totalTokens'].sort(),
    );
    expect(lines[0]).toMatchObject({ event: 'prompt.assembled', totalChars: 44, totalTokens: 11, correlationId: 'req-1', reqId: 'req-1' });
    expect(Object.keys(lines[0]!.sections[1]).sort()).toEqual(['chars', 'name', 'source', 'tokens', 'wrapped']);
  });

  it('survives the pino redact list (section metadata kept, content keys removed)', () => {
    const { lines, log } = capture();
    logPrompt(log, { feature: 'review', provider: 'p', model: 'm', sessionId: 's', sections });
    expect(lines[0]!.sections).toEqual(sections);
    log.info({ messages: ['SECRET'], data: { content: 'SECRET2', nested: { diff: 'SECRET3' } }, req: { headers: { authorization: 'Bearer SECRET4' } } }, 'x');
    const out = JSON.stringify(lines[1]);
    for (const m of ['SECRET', 'SECRET2', 'SECRET3', 'SECRET4']) expect(out).not.toContain(m);
  });

  it('verbose records (debug) keep sample/sha256/fileStats through redaction', () => {
    const { lines, log } = capture();
    const verbose: PromptSectionInfo[] = [
      { ...sections[0]!, sample: 'redacted preview', sha256: 'abc123abc123' },
      { ...sections[1]!, fileStats: [{ path: 'a.ts', additions: 1, deletions: 2, chars: 9 }] },
    ];
    logPrompt(log, { feature: 'review', provider: 'p', model: 'm', sessionId: 's', sections: verbose, verbose: true });
    expect(lines[0]!.level).toBe(20);
    expect(lines[0]!.sections).toEqual(verbose);
  });

  it('non-verbose goes to info', () => {
    const { lines, log } = capture();
    logPrompt(log, { feature: 'review', provider: 'p', model: 'm', sessionId: 's', sections });
    expect(lines[0]!.level).toBe(30);
  });
});

describe('Fastify genReqId', () => {
  it('request ids are uuids carried as reqId bindings', async () => {
    const lines: Record<string, any>[] = [];
    const stream = new Writable({ write(c, _e, cb) { lines.push(JSON.parse(c.toString())); cb(); } });
    const app = Fastify({ genReqId: () => '11111111-1111-4111-8111-111111111111', logger: { level: 'info', stream } });
    app.get('/x', async (req) => { req.log.info({ id: (req.log as any).bindings().reqId }, 'hi'); return {}; });
    await app.inject({ url: '/x' });
    expect(lines.find((l) => l.msg === 'hi')!.id).toBe('11111111-1111-4111-8111-111111111111');
  });
});

describe('RunLogger.record', () => {
  it('goes to pino only: no SSE publish, no buffer', () => {
    const bus = new RunBus();
    const { lines, log } = capture();
    const rl = new RunLogger(bus, ['r1'], log as never, { correlationId: 'c1' }).forRun('r1', { runId: 'r1' });
    rl.record('info', { event: 'prompt.assembled', sections: [] }, 'prompt assembled');
    expect(lines[0]).toMatchObject({ event: 'prompt.assembled', correlationId: 'c1', runId: 'r1' });
    expect(bus.buffer('r1')).toHaveLength(0);
  });
});

describe('intent prompt sections', () => {
  it('describes names/sources/sizes without any doc, issue or PR text', () => {
    const n = normalizeInputs({
      title: 'TITLEMARK_1', body: 'DESCMARK_2', branch: 'feat/x', commits: ['COMMITMARK_3'],
      files: [{ path: 'src/a.ts', additions: 1, deletions: 0 }],
      issues: [{ number: 4, title: 'T', body: 'ISSUEMARK_4', state: 'open' }],
      docs: [{ path: 'docs/plan.md', content: 'DOCMARK_5' }],
      unresolved: [],
    });
    const { messages, sections } = buildIntentPrompt(n);
    expect(messages[1]!.content).toContain('DOCMARK_5');
    expect(sections.map((s) => s.name)).toEqual(
      ['system', 'pr_title', 'pr_description', 'issue#4', 'doc:docs/plan.md', 'branch', 'commits', 'files'],
    );
    expect(sections.find((s) => s.name === 'issue#4')!.source).toBe('github_issue');
    expect(sections.find((s) => s.name === 'doc:docs/plan.md')!.source).toBe('repo_doc');
    const json = JSON.stringify(sections);
    for (const m of ['TITLEMARK_1', 'DESCMARK_2', 'COMMITMARK_3', 'ISSUEMARK_4', 'DOCMARK_5']) expect(json).not.toContain(m);
  });
});

describe('startup warning when PROMPT_LOG_VERBOSE is ignored', () => {
  const run = async (e: Record<string, string>) => {
    const lines: Record<string, any>[] = [];
    const logStream = new Writable({
      write(c, _e, cb) {
        for (const l of c.toString().split('\n').filter(Boolean)) lines.push(JSON.parse(l));
        cb();
      },
    });
    const app = await buildApp({ config: loadConfig(env({ LOG_LEVEL: 'info', ...e })), logStream });
    await app.close();
    return lines;
  };

  it('logs one warn line when the flag is set outside development', async () => {
    // Only count this warning: without a database (CI unit job) boot also warns
    // that stale-run reaping failed, which is unrelated to the flag.
    const warns = (await run({ NODE_ENV: 'test', PROMPT_LOG_VERBOSE: 'true' })).filter(
      (l) => l.level === 40 && String(l.msg).includes('PROMPT_LOG_VERBOSE'),
    );
    expect(warns).toHaveLength(1);
    expect(warns[0]!.msg).toContain('PROMPT_LOG_VERBOSE is ignored');
  });
  it('builds with a logStream in development (stream wins over the pretty transport)', async () => {
    const lines = await run({ NODE_ENV: 'development' });
    expect(Array.isArray(lines)).toBe(true);
  });
  it('logs no warning when the flag is unset', async () => {
    const lines = await run({ NODE_ENV: 'test' });
    expect(lines.some((l) => String(l.msg).includes('PROMPT_LOG_VERBOSE'))).toBe(false);
  });
});
