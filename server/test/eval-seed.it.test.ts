import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { seedEvalCaseInputs } from '../src/db/seed-eval-cases.js';
import { validateCaseInput } from '../src/modules/evals/helpers.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

describe('seed eval case inputs', () => {
  const inputs = seedEvalCaseInputs();

  it('has a balanced curated set that passes API validation', () => {
    expect(inputs.length).toBeGreaterThanOrEqual(8);
    const kinds = inputs.flatMap((c) => c.expected_output.map((e) => e.kind));
    expect(kinds.filter((k) => k === 'must_find').length).toBeGreaterThanOrEqual(5);
    expect(kinds.filter((k) => k === 'must_not_flag').length).toBeGreaterThanOrEqual(2);
    expect(inputs.filter((c) => c.expected_output.length === 0).length).toBeGreaterThanOrEqual(1);
    const names: string[] = [];
    for (const c of inputs) {
      expect(validateCaseInput(c, names, names.length)).toBeNull();
      names.push(c.name);
    }
  });

  it('uses only obviously fake secrets', () => {
    const all = inputs.map((c) => c.input_diff).join('\n');
    expect(all).not.toMatch(/sk_live_|sk_test_|ghp_|AKIA[0-9A-Z]{8}/);
  });
});

d('Seed eval cases (Testcontainers pg)', () => {
  let pg: PgFixture;
  beforeAll(async () => {
    pg = await startPg();
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-40: seeding twice leaves the same cases on the Security Reviewer', async () => {
    const db = pg.handle.db;
    await seed(db);
    const [agent] = await db.select().from(t.agents).where(eq(t.agents.name, 'Security Reviewer'));
    const count = async () =>
      (await db.select().from(t.evalCases).where(eq(t.evalCases.agentId, agent!.id))).length;
    const first = await count();
    expect(first).toBe(seedEvalCaseInputs().length);
    await seed(db);
    expect(await count()).toBe(first);
  });
});
