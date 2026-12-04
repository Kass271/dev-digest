# reviewer-core: architecture

The innermost ring of DevDigest (see `.claude/skills/onion-architecture` §9): **diff in → grounded review out**.
No DB, GitHub, filesystem or `process.env`. The only side effect is the injected `LLMProvider`.
The server imports it as TypeScript source through the `@devdigest/reviewer-core` path alias (public API = `src/index.ts` only).

## Files
| File | Role | Pure? |
|---|---|---|
| `src/prompt.ts` | `assemblePrompt(parts)` builds system + user prompt; `wrapUntrusted(label, text)` fences author-controlled text; `INJECTION_GUARD` is appended to every system prompt | yes |
| `src/review/run.ts` | `reviewPullRequest(input)`: the engine entry. Picks the mode, calls the LLM per chunk, reduces, grounds, scores, totals tokens and cost | LLM via port |
| `src/review/reduce.ts` | `reduceReviews` (merge partials), `scoreFromFindings` (deterministic score), `sliceDiff` (one file's diff for a map chunk) | yes |
| `src/grounding.ts` | `groundFindings`: the citation gate. A finding survives only if its line range hits a real hunk of a file in the diff | yes |
| `src/llm/structured.ts` | Zod → JSON Schema, `extractJson`, `parseWithRepair` (one repair pass) | yes |
| `src/llm/openrouter.ts` | `OpenRouterProvider`: an OpenAI-SDK client for OpenRouter (see Insights: vendor code inside the core) | **no** (network) |
| `src/output/to-review.ts` | `toReviewPayload`: Review → GitHub review body + inline comments + event; `gateTriggered`, `countBlockers` for CI | yes |

## Run sequence
```mermaid
sequenceDiagram
  participant S as server run-executor
  participant R as reviewPullRequest
  participant L as LLMProvider (injected)
  S->>R: diff, systemPrompt, model, strategy, slots (repoMap, task, …)
  R->>R: selectMode(strategy, diff, mapThresholdLines=400)
  loop one chunk (single-pass) or one per file (map-reduce)
    R->>R: assemblePrompt → wrapUntrusted(diff, PR text)
    R->>L: completeStructured(schema=Review)
    L-->>R: data, raw, tokens, costUsd
  end
  R->>R: reduceReviews(partials) → groundFindings → scoreFromFindings(kept)
  R-->>S: review, grounding, dropped, mode, assembly, tokensIn/Out, costUsd, raw
```

## Invariants (what callers can rely on)
1. **Grounding is mandatory.** Every returned finding cites a file in the diff and, unless its `kind` is full-file (`secret_leak`, `lethal_trifecta`, `phantom`, `hook`), a line inside a hunk. Dropped findings come back in `dropped` with a reason.
2. **The score is derived, never trusted.** `score = clamp(100 − 35·CRITICAL − 12·WARNING − 3·SUGGESTION)` over the *surviving* findings. The model's own score is discarded.
3. **The verdict is the worst across chunks** (`request_changes > comment > approve`).
4. **Cost is all-or-nothing.** `costUsd` is the sum over chunks, or `null` if any chunk's cost is unknown. A partial sum would under-report. The server stores it on `agent_runs.cost_usd`.
5. **Untrusted text is fenced.** Diff and PR text go through `wrapUntrusted`. The system prompt tells the model that fenced content is data.
6. **Cancellation is cooperative.** `checkCancelled()` is called between chunks; it throws to abort.

## Extension points
`ReviewInput` slots that later milestones fill: `skills`, `memory`, `specs`, `callers`, `repoMap`, `prDescription`, `task`. An omitted slot means its prompt section is left out, so a new slot can't change existing prompts.

## Tests
`test/prompt.test.ts` (assembly, fencing), `test/run.test.ts` (full run with a stub LLM: single-pass, map-reduce, grounding drop, score), `test/to-review.test.ts` (payload, gate). Hermetic: `npm test`, no keys or network.
