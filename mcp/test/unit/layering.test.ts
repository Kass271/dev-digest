import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Onion layering inside mcp/src (dependencies point inward):
 *   index.ts / server.ts (composition) → tools/ (MCP adapter) → domain/ ← api/ (HTTP adapter)
 * domain/ owns the read models (model.ts) and the outbound port (ports.ts) that
 * api/client.ts implements; it never imports an adapter, the SDK or Zod.
 */
const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
// Static `import … from`, `export … from`, side-effect `import '…'` and dynamic `import('…')`.
const IMPORT_RE = /(?:^\s*(?:import|export)[^'"]*?from\s+|^\s*import\s+|\bimport\s*\(\s*)['"]([^'"]+)['"]/gm;
const importsOf = (rel: string) => [...readFileSync(join(SRC, rel), 'utf8').matchAll(IMPORT_RE)].map((m) => m[1] as string);
const dir = (d: string) => readdirSync(join(SRC, d)).filter((f) => f.endsWith('.ts')).map((f) => `${d}/${f}`);

describe('layering', () => {
  it('domain/ imports only domain/ and errors — never config, api/, tools/, the SDK or Zod', () => {
    for (const f of dir('domain')) {
      for (const spec of importsOf(f)) {
        expect(spec, `${f} imports ${spec}`).toMatch(/^\.\/[\w-]+\.js$|^\.\.\/errors\.js$/);
      }
    }
  });

  it('api/ never imports tools/ or the MCP SDK', () => {
    for (const f of dir('api')) {
      for (const spec of importsOf(f)) {
        expect(spec, `${f} imports ${spec}`).not.toMatch(/tools\/|@modelcontextprotocol/);
      }
    }
  });

  it('tools/ reach the API only through the port type (no adapter construction)', () => {
    for (const f of dir('tools')) {
      expect(readFileSync(join(SRC, f), 'utf8'), f).not.toMatch(/new DevDigestApi\(/);
    }
  });
});
