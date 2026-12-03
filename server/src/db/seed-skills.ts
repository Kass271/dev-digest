/**
 * Sample skills seeded into the default workspace (bodies adapted from the
 * design's SKILL_DETAIL). Skills are configuration TEXT only — the review
 * engine delimits them into the prompt as review criteria; nothing executes.
 */
export interface SeedSkill {
  name: string;
  description: string;
  type: 'rubric' | 'convention' | 'security' | 'custom';
  body: string;
  /** Link to this seeded agent (by name) when the skill is first created. */
  linkTo?: string;
}

export const SEED_SKILLS: SeedSkill[] = [
  {
    name: 'pr-quality-rubric',
    description: 'Rubric for evaluating overall PR quality across correctness, tests, and clarity.',
    type: 'rubric',
    linkTo: 'General Reviewer',
    body: `# PR Quality Rubric

Evaluate the pull request against the following dimensions. For each, return a
finding only when the issue is **worth the author's time** — aim for 5 high-signal
findings, not 50.

## Correctness
- Does the change do what the PR description claims?
- Are edge cases (empty input, nulls, concurrency) handled?

## Security
- Any secrets, tokens, or credentials in the diff?
- Untrusted input reaching a sink (SQL, shell, fetch)?

## Tests
- New branches covered by assertions?
- Are tests meaningful (not just snapshot churn)?

## Scope
- Does the diff stay within the stated intent?
- Flag out-of-scope changes separately rather than blocking.`,
  },
  {
    name: 'no-then-chains',
    description: 'House rule: always use async/await instead of .then() chains.',
    type: 'convention',
    body: `# No .then() chains

House convention. Prefer \`async/await\` over \`.then()\` promise chains for
readability and correct error propagation.

## Rule
Flag any new \`.then(\` / \`.catch(\` chain in application code (not tests).

## Good
\`\`\`ts
const user = await db.users.find(id);
\`\`\`

## Avoid
\`\`\`ts
db.users.find(id).then((user) => …);
\`\`\``,
  },
  {
    name: 'secret-leakage-gate',
    description: 'Detects sk_live, service_role, and NEXT_PUBLIC_ secret patterns in diffs.',
    type: 'security',
    linkTo: 'Security Reviewer',
    body: `# Secret leakage gate

Report a CRITICAL security finding for any added line that contains:
- a live payment key (\`sk_live_\`, \`rk_live_\`)
- a Supabase \`service_role\` key or JWT
- a secret exposed to the browser via a \`NEXT_PUBLIC_\` variable
- a private key block (\`-----BEGIN … PRIVATE KEY-----\`)

Cite the exact line. Test fixtures are NOT an exemption.`,
  },
  {
    name: 'test-quality-rubric',
    description: 'What a meaningful test looks like: behaviour, edge cases, no flakiness — with good and bad examples.',
    type: 'rubric',
    linkTo: 'Test Quality Reviewer',
    body: `# Test quality rubric

Report a WARNING when changed behaviour has no test, and a CRITICAL when a changed
error/security path (auth, payments, rate limiting) has no test at all.

## Rules
1. Every new branch or error path has a test that would FAIL if it regressed.
2. Assert observable behaviour (return value, response, persisted state), not
   internal calls.
3. No real time, network or randomness — inject clocks and fakes.
4. One behaviour per test; the name says what is expected.

## Good
\`\`\`ts
it('returns 429 once the bucket is empty', async () => {
  const clock = fakeClock(0);
  const limiter = rateLimit(2, 60_000, clock);
  await hit(limiter); await hit(limiter);
  expect((await hit(limiter)).status).toBe(429);
});
\`\`\`

## Bad
\`\`\`ts
it('works', async () => {
  const limiter = rateLimit();
  expect(() => limiter(req, res, next)).not.toThrow(); // asserts nothing
  await new Promise((r) => setTimeout(r, 1000));     // real time → flaky
});
\`\`\``,
  },
  {
    name: 'api-contract-rules',
    description: 'API contract rules for HTTP/JSON endpoints — validation, error shape, status codes — with good and bad examples.',
    type: 'convention',
    linkTo: 'API Contract Reviewer',
    body: `# API contract rules

Report a CRITICAL for a breaking change to an existing response shape or status
code, and a WARNING for the other rules below.

## Rules
1. Validate every request body/query at the boundary (schema), never trust req.body.
2. Errors use one envelope: \`{ error: { code, message } }\`; never send stack traces
   or raw driver/upstream messages.
3. Use precise status codes: 400/422 invalid input, 401/403 auth, 404 missing,
   409 conflict, 429 rate limited (with Retry-After), 5xx only for server faults.
4. List endpoints are paginated and capped.

## Good
\`\`\`ts
app.post('/webhooks', { schema: { body: WebhookBody } }, async (req, reply) => {
  if (!verifySignature(req)) return reply.code(401).send({ error: { code: 'bad_signature', message: 'Invalid signature' } });
  await handle(req.body);
  return reply.code(204).send();
});
\`\`\`

## Bad
\`\`\`ts
app.post('/webhooks', async (req, res) => {
  try { await handle(req.body); res.json({ ok: true }); }   // body never validated
  catch (e) { res.status(500).send(e.stack); }               // leaks internals
});
\`\`\``,
  },
];
