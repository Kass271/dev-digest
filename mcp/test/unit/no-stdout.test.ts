import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * stdout belongs to the MCP protocol (plan NFR-3, AC-10, AC-11): no source file
 * may write to it, and only `index.ts` may touch `process.env`.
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
  // Parse + re-print without comments, so `//` or `/*` inside strings, regexes and templates is kept.
  const stripComments = (s: string) =>
    ts.createPrinter({ removeComments: true }).printFile(ts.createSourceFile('x.ts', s, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS));
  const sources = files(SRC).map((p) => ({ p: p.slice(SRC.length), text: stripComments(readFileSync(p, 'utf8')) }));

  it('comment stripping keeps code that follows // or /* inside strings', () => {
    const code = stripComments("const a = 'x//y'; console.log(a); const g = '/*'; process.stdout.write(g); // note");
    expect(code).toMatch(/console\.log/);
    expect(code).toMatch(/process\.stdout/);
    expect(code).not.toContain('note');
  });

  // console['log'](…) and `const { log } = console` reach stdout without dot access.
  const CONSOLE_INDIRECT = /\bconsole\s*\[|\}\s*=\s*console\b/;
  it('the indirect-console pattern catches bracket access and destructuring', () => {
    expect("console['log'](x)").toMatch(CONSOLE_INDIRECT);
    expect('const { log } = console;').toMatch(CONSOLE_INDIRECT);
    expect('console.error(x)').not.toMatch(CONSOLE_INDIRECT);
  });

  it('never writes to stdout', () => {
    for (const { p, text } of sources) {
      // Every console method except error/warn/trace writes to stdout.
      expect(text, p).not.toMatch(/\bconsole\s*\.\s*(?!error\b|warn\b|trace\b)\w+/);
      expect(text, p).not.toMatch(CONSOLE_INDIRECT);
      expect(text, p).not.toMatch(/process\.stdout\b|process\s*\[\s*['"`]stdout|\{\s*stdout\s*\}\s*=\s*process\b/);
      expect(text, p).not.toMatch(/\{[^}]*\bstdout\b[^}]*\}\s*from\s*['"](node:)?process['"]/);
      expect(text, p).not.toMatch(/\bwriteSync\s*\(\s*1\s*,/); // fd 1 = stdout
    }
  });

  it('reads process.env only in index.ts', () => {
    for (const { p, text } of sources) {
      if (p === 'index.ts') continue;
      expect(text, p).not.toMatch(/process\.env|process\s*\[\s*['"`]env/);
      expect(text, p).not.toMatch(/\{[^}]*\benv\b[^}]*\}\s*from\s*['"](node:)?process['"]/);
    }
  });

  it('never imports server, client or reviewer-core code, nor @devdigest/shared', () => {
    for (const { p, text } of sources) {
      // `from '…'`, side-effect `import '…'`, dynamic `import('…')` and `require('…')`.
      expect(text, p).not.toMatch(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](\.\.\/)+(server|client|reviewer-core)\//);
      expect(text, p).not.toMatch(/@devdigest\/(shared|reviewer-core)/);
    }
  });

  it('never calls the paid conventions extraction or the run cancel route', () => {
    for (const { p, text } of sources) {
      expect(text, p).not.toMatch(/conventions\/extract\b|\/cancel\b/);
    }
  });
});
