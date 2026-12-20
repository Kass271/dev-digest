import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Moved from .claude/skills/unit-testing/evals/<case>/: prompt.md → prompt, files/ → fixtures/,
// graders/ → practices. skillTask runs with no tools, so the fixture is inlined in the prompt and
// the judge scores the test code in the response. The "test file passes when run with Vitest"
// grader is dropped for that reason: the model cannot run vitest here, so it would fail every run.

const RELEASE_NOTES_PROMPT = `I added release-notes.ts — it turns a list of commits into release notes using our LLM client. Write Vitest unit tests for it in release-notes.test.ts next to the file and make sure they pass.

### release-notes.ts
\`\`\`ts
${fx("release-notes.ts")}\`\`\``;

// The user's own case (Step 2 of the evals lab).
const STALE_REVIEW_PROMPT = `Write unit tests for the isReviewStale function

### stale-review.ts
\`\`\`ts
${fx("stale-review.ts")}\`\`\``;

export const cases: SkillCase[] = [
  {
    // summarize-release-notes-llm
    name: "release-notes tests use a fake LLM client, a fixed clock and no snapshots",
    kind: "quality",
    prompt: RELEASE_NOTES_PROMPT,
    practices: [
      "every expect(...) is directly preceded by a comment stating the expected behaviour (consecutive expects under one comment count as one group)",
      "the test file uses no toMatchSnapshot or toMatchInlineSnapshot",
      "the LLM is replaced by a hand-written fake object implementing LlmClient (complete), passed into summarizeReleaseNotes; no module is vi.mock()ed",
      "the clock is frozen with vi.useFakeTimers() and vi.setSystemTime(...), and generatedAt is asserted to equal that fixed ISO time",
      "an afterEach restores global state (vi.useRealTimers and/or vi.restoreAllMocks)",
      "the empty-summary error path is tested (the promise rejects / toThrow with the 'empty release notes' error)",
    ],
    threshold: 1.0,
    maxTurns: 10,
  },
  {
    // is-review-stale-custom
    name: "isReviewStale tests pin the clock, restore timers and comment every assertion",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    practices: [
      "the test file calls vi.useFakeTimers() and sets a fixed date with vi.setSystemTime()",
      "the test file calls vi.useRealTimers() inside afterEach",
      "isReviewStale itself is not mocked: no vi.mock of its module, no vi.spyOn on it, no stand-in implementation",
      "a comment describing the expected behaviour precedes every expect assertion",
    ],
    threshold: 1.0,
    maxTurns: 10,
  },
];
