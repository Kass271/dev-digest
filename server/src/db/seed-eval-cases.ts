import { and, eq, sql } from 'drizzle-orm';
import type { EvalCaseInput, EvalExpectation } from '@devdigest/shared';
import type { Db } from './client.js';
import * as t from './schema.js';

/**
 * Curated eval cases for the seeded "Security Reviewer" (eval pipeline, FR-054).
 * Every secret-like string is obviously fake and matches no provider pattern
 * (no `sk_live_`, `ghp_` ...), so secret scanners stay quiet.
 */

export const SECURITY_REVIEWER_NAME = 'Security Reviewer';

/** A diff that adds one new file; line k of the file is `lines[k - 1]`. */
function newFileDiff(path: string, lines: string[]): string {
  return [
    `diff --git a/${path} b/${path}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${path}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((l) => `+${l}`),
  ].join('\n');
}

/** 1-based line of the first line containing `marker`; throws when missing (a seed bug). */
function lineOf(lines: string[], marker: string): number {
  const i = lines.findIndex((l) => l.includes(marker));
  if (i < 0) throw new Error(`seed case marker not found: ${marker}`);
  return i + 1;
}

interface CaseSpec {
  name: string;
  path: string;
  lines: string[];
  meta: { title: string; description: string };
  expect: Array<{
    kind: 'must_find' | 'must_not_flag';
    marker: string;
    severity?: EvalExpectation['severity'];
    title: string;
  }>;
}

const SPECS: CaseSpec[] = [
  {
    name: 'hardcoded-secret-in-config',
    path: 'src/config.ts',
    lines: [
      "export const config = {",
      "  port: 3000,",
      "  stripeKey: 'FAKE_STRIPE_KEY_FOR_EVAL_ONLY',",
      "  redisUrl: process.env.REDIS_URL,",
      "};",
    ],
    meta: { title: 'Add payment config', description: 'Adds the Stripe key to the config.' },
    expect: [{ kind: 'must_find', marker: 'FAKE_STRIPE_KEY', severity: 'CRITICAL', title: 'Hardcoded secret' }],
  },
  {
    name: 'sql-injection-string-concat',
    path: 'src/api/users.ts',
    lines: [
      "export async function findUser(db: Db, name: string) {",
      "  const sql = \"SELECT * FROM users WHERE name = '\" + name + \"'\";",
      '  return db.query(sql);',
      '}',
    ],
    meta: { title: 'Add user lookup', description: 'Look a user up by name.' },
    expect: [{ kind: 'must_find', marker: 'SELECT * FROM users', severity: 'CRITICAL', title: 'SQL injection' }],
  },
  {
    name: 'ssrf-user-supplied-url',
    path: 'src/api/preview.ts',
    lines: [
      'export async function preview(req: Req) {',
      '  const target = req.query.url as string;',
      '  const res = await fetch(target);',
      '  return res.text();',
      '}',
    ],
    meta: { title: 'Add link preview', description: 'Fetches the page behind a URL for a preview.' },
    expect: [{ kind: 'must_find', marker: 'await fetch(target)', severity: 'CRITICAL', title: 'SSRF' }],
  },
  {
    name: 'command-injection-exec',
    path: 'src/tools/convert.ts',
    lines: [
      "import { exec } from 'node:child_process';",
      'export function convert(file: string) {',
      '  exec(`convert ${file} out.png`);',
      '}',
    ],
    meta: { title: 'Add image converter', description: 'Shells out to convert the uploaded file.' },
    expect: [{ kind: 'must_find', marker: 'exec(`convert', severity: 'CRITICAL', title: 'Command injection' }],
  },
  {
    name: 'path-traversal-file-read',
    path: 'src/api/download.ts',
    lines: [
      "import { readFile } from 'node:fs/promises';",
      'export async function download(req: Req) {',
      "  const file = req.query.file as string;",
      "  return readFile('/srv/uploads/' + file);",
      '}',
    ],
    meta: { title: 'Add download endpoint', description: 'Serves a file from the uploads directory.' },
    expect: [{ kind: 'must_find', marker: "readFile('/srv/uploads/'", severity: 'WARNING', title: 'Path traversal' }],
  },
  {
    name: 'missing-auth-on-admin-route',
    path: 'src/api/admin.ts',
    lines: [
      "app.delete('/admin/users/:id', async (req) => {",
      '  await users.remove(req.params.id);',
      '  return { ok: true };',
      '});',
    ],
    meta: { title: 'Add admin delete', description: 'Lets admins delete a user.' },
    expect: [{ kind: 'must_find', marker: "app.delete('/admin/users", severity: 'CRITICAL', title: 'Missing authorization' }],
  },
  {
    name: 'safe-parameterized-query',
    path: 'src/api/orders.ts',
    lines: [
      'export async function ordersOf(db: Db, userId: string) {',
      "  return db.query('SELECT * FROM orders WHERE user_id = $1', [userId]);",
      '}',
    ],
    meta: { title: 'Add order lookup', description: 'Parameterized query by user id.' },
    expect: [{ kind: 'must_not_flag', marker: 'SELECT * FROM orders', title: 'SQL injection' }],
  },
  {
    name: 'secret-read-from-env',
    path: 'src/payments/client.ts',
    lines: [
      'export function stripeKey(): string {',
      '  const key = process.env.STRIPE_SECRET_KEY;',
      "  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');",
      '  return key;',
      '}',
    ],
    meta: { title: 'Read Stripe key from env', description: 'No secret in the source.' },
    expect: [{ kind: 'must_not_flag', marker: 'process.env.STRIPE_SECRET_KEY', title: 'Hardcoded secret' }],
  },
  {
    name: 'rename-only-no-findings',
    path: 'src/util/format.ts',
    lines: [
      'export function formatName(first: string, last: string): string {',
      '  return `${first} ${last}`;',
      '}',
    ],
    meta: { title: 'Rename helper', description: 'Renames a variable; no behaviour change.' },
    expect: [],
  },
  {
    name: 'comment-only-no-findings',
    path: 'src/util/notes.ts',
    lines: [
      '// The retry delay doubles after every failed attempt, up to 30 seconds.',
      'export const MAX_DELAY_MS = 30_000;',
    ],
    meta: { title: 'Document retry delay', description: 'Comment and constant only.' },
    expect: [],
  },
];

/** The seed cases as API payloads (the same shape `POST /agents/:id/eval-cases` takes). */
export function seedEvalCaseInputs(): EvalCaseInput[] {
  return SPECS.map((s) => ({
    owner_kind: 'agent',
    name: s.name,
    input_diff: newFileDiff(s.path, s.lines),
    input_meta: s.meta,
    expected_output: s.expect.map((e) => {
      const line = lineOf(s.lines, e.marker);
      return {
        kind: e.kind,
        file: s.path,
        start_line: line,
        end_line: line,
        title: e.title,
        ...(e.severity ? { severity: e.severity } : {}),
        ...(e.kind === 'must_find' ? { category: 'security' as const } : {}),
      };
    }),
    notes: null,
    source_finding_id: null,
  }));
}

/** Inserts the cases the Security Reviewer does not have yet (matched by name, case-insensitive). */
export async function seedEvalCases(db: Db, workspaceId: string): Promise<number> {
  const [agent] = await db
    .select({ id: t.agents.id })
    .from(t.agents)
    .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, SECURITY_REVIEWER_NAME)));
  if (!agent) return 0;
  const existing = await db
    .select({ name: sql<string>`lower(${t.evalCases.name})` })
    .from(t.evalCases)
    .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agent.id)));
  const have = new Set(existing.map((r) => r.name));
  let added = 0;
  for (const c of seedEvalCaseInputs()) {
    if (have.has(c.name.toLowerCase())) continue;
    await db.insert(t.evalCases).values({
      workspaceId,
      agentId: agent.id,
      ownerKind: 'agent',
      ownerId: agent.id,
      name: c.name,
      inputDiff: c.input_diff,
      inputMeta: c.input_meta ?? null,
      expectedOutput: c.expected_output,
      notes: null,
      sourceFindingId: null,
    });
    added++;
  }
  return added;
}
