import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * stdout belongs to the MCP protocol (plan NFR-3, AC-10, AC-11): no source file
 * may write to it, and only `config.ts`/`index.ts` may touch `process.env`.
 */
const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('source hygiene', () => {
  // Code only: comments may (and do) mention process.env, @devdigest/shared or the extract route.
  const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const sources = files(SRC).map((p) => ({ p: p.slice(SRC.length), text: stripComments(readFileSync(p, 'utf8')) }));

  it('never writes to stdout', () => {
    for (const { p, text } of sources) {
      expect(text, p).not.toMatch(/console\.(log|info|debug|dir|table)\(/);
      expect(text, p).not.toMatch(/process\.stdout\.write/);
    }
  });

  it('reads process.env only in index.ts', () => {
    for (const { p, text } of sources) {
      if (p === 'index.ts') continue;
      expect(text, p).not.toMatch(/process\.env/);
    }
  });

  it('never imports server, client or reviewer-core code, nor @devdigest/shared', () => {
    for (const { p, text } of sources) {
      expect(text, p).not.toMatch(/from ['"](\.\.\/)+(server|client|reviewer-core)\//);
      expect(text, p).not.toMatch(/@devdigest\/(shared|reviewer-core)/);
    }
  });

  it('never calls the paid conventions extraction or the run cancel route', () => {
    for (const { p, text } of sources) {
      expect(text, p).not.toMatch(/conventions\/extract\b|\/cancel\b/);
    }
  });
});
