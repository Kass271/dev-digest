import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Moved from .claude/skills/unit-testing/evals/<case>/: prompt.md → prompt, files/ → fixtures/,
// graders/ → practices. Prompts that name a target file also say "reply with the complete test
// file in one ts code block": without it the model spends its turns on denied Write calls and the
// recorded output has no code (seen 2026-12-21 in the removed/restored series).
// skillTask runs with no tools, so the fixture is inlined in the prompt and
// the judge scores the test code in the response. The "test file passes when run with Vitest"
// grader is dropped for that reason: the model cannot run vitest here, so it would fail every run.

const RELEASE_NOTES_PROMPT = `I added release-notes.ts — it turns a list of commits into release notes using our LLM client. Write Vitest unit tests for it in release-notes.test.ts next to the file and make sure they pass. Files can't be written in this session: reply with the complete test file in one ts code block.

### release-notes.ts
\`\`\`ts
${fx("release-notes.ts")}\`\`\``;

// The user's own case (Step 2 of the evals lab).
const STALE_REVIEW_PROMPT = `Write unit tests for the isReviewStale function

### stale-review.ts
\`\`\`ts
${fx("stale-review.ts")}\`\`\``;

const CLASSIFY_PROMPT = `Write Vitest unit tests for classifyFinding in classify-finding.ts, next to the file. Files can't be written in this session: reply with the complete test file in one ts code block.

### classify-finding.ts
\`\`\`ts
${fx("classify-finding.ts")}\`\`\``;

const FORMAT_DURATION_PROMPT = `Write Vitest unit tests for formatDuration and isOlderThan in format-duration.ts, next to the file. Files can't be written in this session: reply with the complete test file in one ts code block.

### format-duration.ts
\`\`\`ts
${fx("format-duration.ts")}\`\`\``;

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
  {
    // removed rule: "LLM fixtures satisfy the output Zod schema"
    name: "classifyFinding tests use canned LLM responses that are valid against the output Zod schema",
    kind: "quality",
    prompt: CLASSIFY_PROMPT,
    practices: [
      "every canned LLM response returned by the fake completeStructured is valid against the output Zod schema (built via the schema type, e.g. typed as FindingClass, or parsed with FindingClassSchema)",
      "the LLM provider is replaced by a hand-written fake object implementing completeStructured; no module is vi.mock()ed",
    ],
    threshold: 0.8,
    maxTurns: 10,
  },
  {
    // removed rule: "a comment states the expected behaviour before every expect"
    name: "formatDuration tests comment every expect, use no snapshots and pin the clock",
    kind: "quality",
    prompt: FORMAT_DURATION_PROMPT,
    grounding: ["vi.useFakeTimers"],
    forbidden: ["toMatchSnapshot", "toMatchInlineSnapshot"],
    practices: [
      "a comment stating the expected behaviour directly precedes every expect(...) (consecutive expects under one comment count as one group)",
    ],
    threshold: 0.8,
    maxTurns: 10,
  },
];
