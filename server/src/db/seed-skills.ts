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
];
