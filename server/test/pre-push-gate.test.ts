import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const GATE = resolve(__dirname, '../../.claude/hooks/pre-push-gate.py');

let root: string;

/** A temp project whose server/package.json defines verify:l06. The real repo is never pushed. */
function makeProject(verifyScript: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'pre-push-gate-'));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  mkdirSync(join(dir, 'server'));
  writeFileSync(
    join(dir, 'server', 'package.json'),
    JSON.stringify({ name: 'tmp', version: '0.0.0', scripts: { 'verify:l06': verifyScript } }),
  );
  return dir;
}

function runGate(input: unknown, env: Record<string, string> = {}) {
  const started = Date.now();
  const r = spawnSync('python3', [GATE], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: process.env.HOME, CLAUDE_PROJECT_DIR: root, ...env },
    timeout: 60_000,
  });
  return { code: r.status, stderr: r.stderr, ms: Date.now() - started };
}

const bash = (command: string) => ({ tool_name: 'Bash', tool_input: { command } });

beforeEach(() => {
  root = makeProject('node -e "process.exit(1)"');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('pre-push gate', () => {
  it('AC-43: non-push calls exit 0 fast and start no check', () => {
    // the check would fail if started, so exit 0 proves it was not run
    for (const input of [bash('git status'), bash('pnpm test'), { tool_name: 'Read', tool_input: { file_path: 'x' } }]) {
      const r = runGate(input);
      expect(r.code).toBe(0);
      expect(r.ms).toBeLessThan(1000);
    }
  });

  it('denies a push with exit 2 and the reason when verify:l06 fails', () => {
    const r = runGate(bash('git push origin main'));
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('verify:l06 failed');
  });

  it('allows a push when verify:l06 passes', () => {
    rmSync(root, { recursive: true, force: true });
    root = makeProject('node -e "process.exit(0)"');
    expect(runGate(bash('git push')).code).toBe(0);
  });

  it('gates a push hidden in a compound command with -C', () => {
    const r = runGate(bash('cd x && git -C . push origin y'));
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('verify:l06 failed');
  });

  it('gates path-prefixed git and quoted -C directories', () => {
    for (const c of [
      '/usr/bin/git push origin x',
      'git -C "my dir" push',
      "git -C 'my dir' push origin x",
      'cd x && /usr/local/bin/git -c k=v push',
    ]) {
      const r = runGate(bash(c));
      expect(r.code, c).toBe(2);
      expect(r.stderr).toContain('verify:l06 failed');
    }
  });

  it('does not gate non-push git commands', () => {
    for (const c of ['git status', 'git log --grep=pushed', 'git -C "my dir" status', '/usr/bin/git diff']) {
      expect(runGate(bash(c)).code, c).toBe(0);
    }
  });

  it('denies with "timed out" when the check exceeds the lowered timeout', () => {
    rmSync(root, { recursive: true, force: true });
    root = makeProject('node -e "setTimeout(() => {}, 30000)"');
    const r = runGate(bash('git push'), { PRE_PUSH_GATE_TIMEOUT_S: '1' });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('verify:l06 timed out');
  });

  it('denies with "could not run" when the server directory is missing', () => {
    rmSync(join(root, 'server'), { recursive: true, force: true });
    const r = runGate(bash('git push'));
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('could not run verify:l06');
  });

  it('redacts secret-like tokens from the output tail', () => {
    rmSync(root, { recursive: true, force: true });
    root = makeProject(
      `node -e "console.log('key sk-abcdef1234567890 ghp_abc123 Bearer tok123 ' + 'a'.repeat(40)); process.exit(1)"`,
    );
    const r = runGate(bash('git push'));
    expect(r.code).toBe(2);
    expect(r.stderr).not.toContain('sk-abcdef1234567890');
    expect(r.stderr).not.toContain('ghp_abc123');
    expect(r.stderr).not.toContain('tok123');
    expect(r.stderr).not.toContain('a'.repeat(40));
    expect(r.stderr).toContain('[REDACTED]');
  });

  it('keeps at most the last 20 output lines', () => {
    rmSync(root, { recursive: true, force: true });
    root = makeProject(`node -e "for (let i = 0; i < 50; i++) console.log('line' + i); process.exit(1)"`);
    const r = runGate(bash('git push'));
    expect(r.stderr).toContain('line49');
    expect(r.stderr).not.toContain('line29');
  });

  it('the override allows a failing push and logs it', () => {
    const r = runGate(bash('git push'), { PRE_PUSH_GATE_ACCEPT_RISK: 'urgent hotfix' });
    expect(r.code).toBe(0);
    const log = join(root, '.claude', 'pre-push-gate', 'overrides.log');
    expect(existsSync(log)).toBe(true);
    const entry = JSON.parse(readFileSync(log, 'utf8').trim());
    expect(entry).toMatchObject({ command_class: 'git push', reason: 'urgent hotfix' });
    expect(typeof entry.at).toBe('string');
  });
});
