# `@devdigest/reviewer-core` — the review engine

Pure review logic: **diff → prompt → LLM → grounded findings**. No database,
GitHub, or filesystem; the only side effect is an LLM call through an **injected**
`LLMProvider`, which is what makes it mock-testable.

In the starter the **server** (`@devdigest/api`) is its only consumer — for local
reviews in the studio. (The CI runner that runs the same engine in GitHub Actions
is added back in the Export-to-CI milestone, M6.) The server wires it via a tsconfig
path alias (`@devdigest/reviewer-core` → `../reviewer-core/src`) and consumes the
TypeScript **source** directly (tsx in dev, vitest in tests). The package never
emits JS — its `build` is a type-check.

## Pipeline

```mermaid
flowchart LR
  IN["inputs<br/>diff · system prompt · repo map"] --> PROMPT["assemblePrompt()<br/>prompt.ts"]
  PROMPT --> WRAP["wrapUntrusted() + INJECTION_GUARD<br/>fence untrusted content vs prompt injection"]
  WRAP --> LLM["LLMProvider (injected)<br/>llm/openrouter.ts"]
  LLM --> STRUCT["structured output<br/>llm/structured.ts<br/>Zod → JSON Schema · parse-with-repair"]
  STRUCT --> GROUND["groundFindings()<br/>grounding.ts<br/>mechanical citation gate vs the diff"]
  GROUND --> OUT["Review<br/>verdict · score · grounded findings"]
```

The grounding step is the mandatory gate: a finding that doesn't cite a real line
in the diff is dropped, so the engine can't hallucinate locations. The score is
recomputed deterministically from the **surviving** findings, not trusted from the
model. `review/run.ts` orchestrates the run (single-pass by default).

The engine also accepts optional prompt slots the **later milestones** start
feeding it — `skills` (M2), `memory` (M7), `specs` (M5), `callers` — plus an optional
`intent` (`PromptIntent`: derived PR intent, rendered as a `## PR intent` section wrapped by `wrapUntrusted('pr-intent')`, with an `INTENT_GUARD` added to the system prompt only when present; findings may carry `outside_intent`, a label that never affects severity, score or verdict), a
`reduce()`/map-reduce path and a `toReview()` CI payload helper used from M6.
An omitted slot leaves its section out of the prompt.

`specs` takes `ProjectDocInput` (`{ path, text }`) entries or bare strings, and
renders them under `## Project context`. Bare strings come first, wrapped as
`spec-<i>` with no heading and no budget. Each document gets a `### <path>` heading
(characters outside `A-Za-z0-9._/-` become `_`) and its own untrusted block.
Documents are budgeted by their raw text length (default 60,000 characters,
override with `projectContextBudgetChars`): an empty one, or one that does not
fit, is skipped whole. In map-reduce every call repeats the block.
`ReviewOutcome.projectContext` lists the included and skipped documents.

## Public API

Exported from `src/index.ts`: `resolveProjectDocs` / `renderProjectDoc` (project
documents, with the types `ProjectDocInput` and `ResolvedProjectDocs`),
`assemblePrompt` / `wrapUntrusted` (prompt),
`groundFindings` / `groundingSummary` (grounding), `toJsonSchema` / `extractJson`
/ `parseWithRepair` (structured output), plus the `run` entrypoint and
`reduce`. Contracts (`Review`, `Finding`, `Verdict`, …) come from
`@devdigest/shared`.

## Testing

`npm test` (vitest) — hermetic units with a stubbed `LLMProvider`: prompt
assembly, the grounding gate, `toReview` selection, and a full `run`. No keys,
no network. `npm run typecheck` doubles as the build. See
[`../TESTING.md`](../TESTING.md).
