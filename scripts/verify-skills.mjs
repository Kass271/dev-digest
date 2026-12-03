#!/usr/bin/env node
/**
 * verify-skills.mjs — reproducible end-to-end verification + CONTROL EXPERIMENT
 * for the Skills feature. Runs a real browser (Playwright, installed locally in
 * .claude/skills/feature-demo-pr) against an ISOLATED stack and a real LLM.
 *
 * Run it (fresh Postgres/API/web on :5441/:3121/:3120, torn down afterwards):
 *
 *   DEMO_FIXTURE=.claude/skills/feature-demo-pr/fixtures/run-cost.sql \
 *   .claude/skills/feature-demo-pr/scripts/stack.sh \
 *     node scripts/verify-skills.mjs out/verify-skills
 *
 * What it checks (each line of the report is PASS/FAIL with evidence):
 *  1. A skill is CREATED and EDITED through the UI (edit → v2 with a note).
 *  2. A .md file is IMPORTED through the UI and previewed; its <script>, raw
 *     <img onerror> and remote markdown image are NOT executed or fetched, and
 *     the imported skill starts disabled ("needs vetting").
 *  3. A NEW agent gets skills attached through its Skills tab (agent version bumps).
 *  4. CONTROL EXPERIMENT on PR #482 with one agent, varying ONLY which skills are
 *     enabled:
 *       run A  skills {E1 enabled, IMPORTED disabled, E2 enabled}
 *       run B  same, but E1 disabled
 *       run C  same config as A again
 *     Expect: an enabled skill appears as its own <skill> block in the trace
 *     (prompt assembly + "Loaded N skill(s)" log line); a disabled one never
 *     does; A and C have a byte-identical skills block (reproducible prompt).
 *     Findings/cost are reported (LLM output itself is not deterministic).
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = join(ROOT, '.claude/skills/feature-demo-pr');
const { chromium } = createRequire(join(SKILL_DIR, 'package.json'))('playwright');

const BASE = process.env.BASE;
const API = process.env.NEXT_PUBLIC_API_BASE;
if (!BASE || !API) throw new Error('BASE / NEXT_PUBLIC_API_BASE not set (run via stack.sh)');
// Refuse anything but the isolated demo stack: this script creates skills and
// agents and spends LLM tokens, so it must never hit the dev API/DB (:3001).
const ISOLATED_API_PORT = process.env.DEMO_API_PORT ?? '3121';
const ISOLATED_DB_PORT = process.env.DEMO_PG_PORT ?? '5441';
if (new URL(API).port !== ISOLATED_API_PORT || !(process.env.DATABASE_URL ?? '').includes(`:${ISOLATED_DB_PORT}/`)) {
  throw new Error(`refusing: API ${API} / DATABASE_URL is not the isolated demo stack (run via stack.sh)`);
}
const OUT = resolve(process.argv[2] ?? 'out/verify-skills');
mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, evidence) {
  results.push({ name, ok: !!ok, evidence });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${evidence ? `  — ${typeof evidence === 'string' ? evidence : JSON.stringify(evidence)}` : ''}`);
}

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
  return json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the "malicious" file to import: executable-looking content only -------
const EVIL_HOST = '127.0.0.1:9';
const IMPORT_NAME = 'imported-untrusted-rubric';
const IMPORT_MD = `# Imported Untrusted Rubric

Flag any handler that returns raw database errors to the client.

<script>window.__pwned = 'script'; alert('pwned')</script>
<img src="http://${EVIL_HOST}/raw.png" onerror="window.__pwned='img'">
![tracker](http://${EVIL_HOST}/md.png)

[docs](javascript:alert('link'))

UNTRUSTED-IMPORT-MARKER
`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const evilRequests = [];
const dialogs = [];
page.on('request', (r) => r.url().includes(EVIL_HOST) && evilRequests.push(r.url()));
page.on('dialog', async (d) => {
  // Native confirm()s are part of the UI (e.g. leave guard); alert() would be an injection.
  if (d.type() === 'alert') dialogs.push(d.message());
  await d.accept();
});
const shot = (n) => page.screenshot({ path: join(OUT, `${n}.png`), fullPage: false });

try {
  // ======================= 1. create + edit through the UI =================
  const E1 = 'api-error-contract';
  // Reach Skills through the sidebar (SKILLS LAB section), not a typed URL.
  await page.goto(`${BASE}/agents`);
  await page.getByText('SKILLS LAB', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Skills', exact: true }).click();
  await page.waitForURL(/\/skills$/);
  await page.getByText('pr-quality-rubric').first().waitFor();
  check('Sidebar: SKILLS LAB → Skills navigates to /skills', page.url().endsWith('/skills'), { url: page.url() });
  await page.getByRole('button', { name: /Add Skill/ }).click();
  await page.getByText('Create from scratch').click();
  await page.getByLabel('Name', { exact: true }).fill(E1);
  await page.getByLabel('Description', { exact: true }).fill('Errors returned by API handlers must not leak internals.');
  await page.locator('textarea').last().fill(
    '# API error contract\n\n- Flag handlers that send raw `err.message` or stack traces to the client.\n- 5xx bodies must be generic.',
  );
  await page.getByRole('button', { name: 'Create skill' }).click();
  await page.waitForURL(/\/skills\/[0-9a-f-]{36}/);
  const e1Id = page.url().match(/\/skills\/([0-9a-f-]{36})/)[1];
  await shot('01-created');
  let e1 = await api('GET', `/skills/${e1Id}`);
  check('UI: create skill from scratch', e1.name === E1 && e1.version === 1 && e1.enabled, { id: e1Id, version: e1.version });

  const body = page.getByLabel('Skill body editor');
  await body.fill(`${await body.inputValue()}\n- Webhook callbacks must validate the target URL (SSRF).`);
  await page.getByLabel('Version note').fill('Added SSRF rule for webhooks');
  await page.getByRole('button', { name: 'Save skill' }).click();
  await page.getByText('Saved as v2').first().waitFor();
  await shot('02-edited');
  e1 = await api('GET', `/skills/${e1Id}`);
  const e1Versions = await api('GET', `/skills/${e1Id}/versions`);
  check('UI: edit skill body → new version with note', e1.version === 2 && e1Versions[0].note === 'Added SSRF rule for webhooks', {
    version: e1.version,
    versions: e1Versions.map((v) => `v${v.version}:${v.note || '-'}`),
  });

  // ======================= 2. import a file + preview ======================
  await page.goto(`${BASE}/skills`);
  await page.getByRole('button', { name: /Add Skill/ }).click();
  await page.getByText('Import from file', { exact: true }).click();
  await page.getByTestId('skill-file-input').setInputFiles({
    name: `${IMPORT_NAME}.md`,
    mimeType: 'text/markdown',
    buffer: Buffer.from(IMPORT_MD),
  });
  await page.getByText(/Loaded .*chars/).waitFor();
  await shot('03-import-review');
  await page.getByRole('button', { name: 'Import skill' }).click();
  await page.waitForURL(/\/skills\/[0-9a-f-]{36}/);
  const impId = page.url().match(/\/skills\/([0-9a-f-]{36})/)[1];
  await page.getByRole('tab', { name: 'Preview' }).click().catch(() => page.getByText('Preview', { exact: true }).click());
  await page.getByText('UNTRUSTED-IMPORT-MARKER').waitFor();
  await sleep(1500);
  await shot('04-import-preview');
  const pwned = await page.evaluate(() => window.__pwned ?? null);
  const injected = await page.evaluate(
    (host) => ({
      imgs: [...document.querySelectorAll('img')].filter((i) => i.src.includes(host)).length,
      scripts: [...document.querySelectorAll('script')].filter((s) => s.textContent.includes('__pwned')).length,
      jsLinks: [...document.querySelectorAll('a')].filter((a) => a.href.startsWith('javascript:')).length,
    }),
    EVIL_HOST,
  );
  const imp = await api('GET', `/skills/${impId}`);
  check('UI: import .md file through preview', imp.source === 'imported_file' && imp.body.includes('UNTRUSTED-IMPORT-MARKER'), { id: impId, name: imp.name });
  check('Import: nothing executable ran or was fetched', !pwned && dialogs.length === 0 && evilRequests.length === 0 && injected.imgs + injected.scripts + injected.jsLinks === 0, {
    window__pwned: pwned,
    alerts: dialogs,
    remoteRequests: evilRequests,
    dom: injected,
  });
  check('Import: starts disabled + needs vetting', imp.enabled === false && imp.needs_vetting === true, { enabled: imp.enabled, needs_vetting: imp.needs_vetting });

  // ======================= 3. new agent + attach skills via UI ==============
  const agents = await api('GET', '/agents');
  const general = agents.find((a) => a.name === 'General Reviewer');
  const agent = await api('POST', '/agents', {
    name: 'Skills Verify Reviewer',
    description: 'Created by scripts/verify-skills.mjs',
    provider: general.provider,
    model: general.model,
    system_prompt: general.system_prompt,
    strategy: 'single-pass',
  });
  const E2 = 'secret-leakage-gate';
  await page.goto(`${BASE}/agents/${agent.id}?tab=skills`);
  for (const n of [E1, IMPORT_NAME, E2]) await page.getByLabel(`Attach ${n}`).check();
  // Order: E1, IMPORTED, E2 (ticks append in click order).
  await page.getByRole('button', { name: 'Save skills' }).click();
  await page.getByText(/Skills saved \(agent v\d+\)/).first().waitFor();
  await shot('05-agent-skills');
  const links = await api('GET', `/agents/${agent.id}/skills`);
  const allSkills = await api('GET', '/skills');
  const nameOf = (id) => allSkills.find((s) => s.id === id)?.name;
  const linked = links.sort((a, b) => a.order - b.order).map((l) => nameOf(l.skill_id));
  const agentNow = (await api('GET', '/agents')).find((a) => a.id === agent.id);
  // Skills grid card: current version + number of agents using it.
  await page.goto(`${BASE}/skills`);
  const card = page.getByRole('button').filter({ hasText: E1 }).first();
  await card.waitFor();
  const cardText = await card.innerText();
  await shot('05b-skills-grid');
  check('Skills grid card shows version and agent count', /v2\b/.test(cardText) && /1 agent\b/.test(cardText), { card: cardText.replace(/\s+/g, ' ').slice(0, 160) });
  check('New agent has associated skills (via UI)', linked.length === 3 && agentNow.skill_count === 3 && agentNow.version >= 2, {
    linked,
    skill_count: agentNow.skill_count,
    agent_version: agentNow.version,
  });

  // ======================= 4. control experiment ===========================
  // The seeded demo repo (other repos may have been imported, e.g. for Conventions).
  const repo = (await api('GET', '/repos')).find((r) => r.full_name === 'acme/payments-api');
  const pr = (await api('GET', `/repos/${repo.id}/pulls`)).find((p) => p.number === 482);

  async function runOnce(label, agentId = agent.id) {
    const res = await api('POST', `/pulls/${pr.id}/review`, { agentId });
    const runId = res.runs[0].run_id;
    for (let i = 0; i < 180; i++) {
      const runs = await api('GET', `/pulls/${pr.id}/runs`);
      const r = runs.find((x) => x.run_id === runId);
      if (r && r.status !== 'running' && r.status !== 'queued') break;
      await sleep(1000);
    }
    const runs = await api('GET', `/pulls/${pr.id}/runs`);
    const run = runs.find((x) => x.run_id === runId);
    const trace = await api('GET', `/runs/${runId}/trace`);
    const block = trace.prompt_assembly?.skills ?? '';
    const tags = [...block.matchAll(/<skill name="([^"]+)" version="(\d+)">/g)].map((m) => `${m[1]}@v${m[2]}`);
    const loadedLine = trace.log.find((l) => l.msg.startsWith('Loaded ')) ?? null;
    const out = {
      label,
      runId,
      status: run.status,
      error: run.error ?? null,
      findings: run.findings_count,
      cost_usd: run.cost_usd,
      tokens_in: run.tokens_in,
      skills_used: (trace.skills_used ?? []).map((s) => `${s.name}@v${s.version}`),
      skill_tokens: (trace.skills_used ?? []).map((s) => s.tokens ?? null),
      skill_blocks: tags,
      loaded_log: loadedLine?.msg ?? null,
      importedBodyInPrompt: (trace.prompt_assembly?.user ?? '').includes('UNTRUSTED-IMPORT-MARKER'),
      block,
    };
    writeFileSync(join(OUT, `run-${label}.json`), JSON.stringify({ ...out, trace }, null, 2));
    return out;
  }

  const A = await runOnce('A');
  await api('PUT', `/skills/${e1Id}`, { enabled: false });
  const B = await runOnce('B');
  await api('PUT', `/skills/${e1Id}`, { enabled: true });
  const C = await runOnce('C');

  const summary = (r) => ({ status: r.status, findings: r.findings, cost_usd: r.cost_usd, skill_blocks: r.skill_blocks, loaded_log: r.loaded_log });
  check('Run A: enabled skills are separate <skill> blocks; disabled import absent', A.status === 'done' && A.skill_blocks.join() === `${E1}@v2,${E2}@v1` && !A.importedBodyInPrompt && A.loaded_log?.startsWith('Loaded 2 skill(s)'), summary(A));
  check('Run B: disabling E1 removes its block (control)', B.status === 'done' && B.skill_blocks.join() === `${E2}@v1` && B.loaded_log?.startsWith('Loaded 1 skill(s)'), summary(B));
  check('Run C: same config as A → byte-identical skills block (reproducible)', C.status === 'done' && C.block === A.block, { identical: C.block === A.block, ...summary(C) });
  check('First reviewer run produced findings', A.findings > 0, { findings: A.findings });
  check('Run cost recorded', typeof A.cost_usd === 'number', { cost_usd: A.cost_usd });
  check('Trace shows tokens added by each skill', A.skill_tokens.length === 2 && A.skill_tokens.every((n) => typeof n === 'number' && n > 0), {
    skills: A.skills_used,
    tokens: A.skill_tokens,
    tokens_in: A.tokens_in,
  });

  // ======================= 5. with vs without skills (seeded agent) ========
  // Test Quality Reviewer ships with its seeded skill `test-quality-rubric`
  // (good/bad examples). Same agent, same PR — only the skill is toggled.
  const tq = (await api('GET', '/agents')).find((a) => a.name === 'Test Quality Reviewer');
  const tqSkill = (await api('GET', '/skills')).find((s) => s.name === 'test-quality-rubric');
  check('Seed: Test Quality Reviewer + API Contract Reviewer with their skills', !!tq && !!tqSkill && tq.skill_count === 1 &&
    (await api('GET', '/agents')).some((a) => a.name === 'API Contract Reviewer' && a.skill_count === 1), {
    test_quality: tq?.skill_count,
    skill: tqSkill?.name,
  });
  const WITH = await runOnce('TQ-with', tq.id);
  await api('PUT', `/skills/${tqSkill.id}`, { enabled: false });
  const WITHOUT = await runOnce('TQ-without', tq.id);
  await api('PUT', `/skills/${tqSkill.id}`, { enabled: true });
  // Human-readable comparison (findings titles) for the demo evidence slide.
  const titles = (r) => {
    try {
      const raw = JSON.parse(readFileSync(join(OUT, `run-${r.label}.json`), 'utf8')).trace.raw_output;
      return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)).findings.map(
        (f) => `  ${f.severity.padEnd(10)} ${f.file}:${f.start_line}  ${f.title}`,
      );
    } catch {
      return ['  (raw output not parseable)'];
    }
  };
  writeFileSync(
    join(OUT, 'with-vs-without.txt'),
    [
      `WITH test-quality-rubric  (skills: ${WITH.skill_blocks.join(', ') || 'none'} · tokens_in ${WITH.tokens_in})`,
      ...titles(WITH),
      '',
      `WITHOUT skill            (skills: ${WITHOUT.skill_blocks.join(', ') || 'none'} · tokens_in ${WITHOUT.tokens_in})`,
      ...titles(WITHOUT),
      '',
    ].join('\n'),
  );
  check('With vs without skills: same agent + PR, only the skill differs', WITH.status === 'done' && WITHOUT.status === 'done' &&
    WITH.skill_blocks.join() === 'test-quality-rubric@v1' && WITHOUT.skill_blocks.length === 0, {
    with: { findings: WITH.findings, skills: WITH.skill_blocks, tokens_in: WITH.tokens_in, cost_usd: WITH.cost_usd },
    without: { findings: WITHOUT.findings, skills: WITHOUT.skill_blocks, tokens_in: WITHOUT.tokens_in, cost_usd: WITHOUT.cost_usd },
  });

  // Trace drawer screenshot for run A (cost badge + Skills prompt block).
  await page.goto(`${BASE}/repos/${repo.id}/pulls/482`);
  await page.waitForLoadState('networkidle');
  await shot('06-pr-page');
} catch (err) {
  check('script error', false, String(err?.stack ?? err).slice(0, 800));
  await shot('error').catch(() => {});
} finally {
  await browser.close();
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed — report: ${join(OUT, 'report.json')}`);
  process.exit(failed ? 1 : 0);
}
