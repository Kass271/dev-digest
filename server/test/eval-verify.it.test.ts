import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GitClient } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder } from '../src/adapters/mocks.js';

// Tiny smoke test for verify:l06: migrations apply, then one POST and one GET of eval cases respond.
const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[eval-verify] Docker not available — skipping integration test.');
}

const DIFF = [
  'diff --git a/src/config.ts b/src/config.ts',
  '--- a/src/config.ts',
  '+++ b/src/config.ts',
  '@@ -10,3 +10,4 @@',
  '   port: 3000,',
  '+  key: 1,',
  '   redisUrl: x,',
].join('\n');

d('verify:l06 smoke (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let agentId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    const [agent] = await db
      .insert(t.agents)
      .values({ workspaceId: ws!.id, name: 'Verify A', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    agentId = agent!.id;
    const git = {
      diff: async () => {
        throw new Error('no clone');
      },
    } as unknown as GitClient;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { embedder: new MockEmbedder(), git },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('creates and lists an eval case', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/eval-cases`,
      payload: {
        owner_kind: 'agent',
        name: 'smoke',
        input_diff: DIFF,
        expected_output: [{ kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 }],
      },
    });
    expect(created.statusCode).toBe(201);
    const listed = await app.inject({ method: 'GET', url: `/agents/${agentId}/eval-cases` });
    expect(listed.statusCode).toBe(200);
    expect(JSON.stringify(listed.json())).toContain('smoke');
  });
});
