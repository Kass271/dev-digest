# Spec: review engine (`reviewPullRequest`)

Status: describes the engine as implemented on `feature/run-cost` (2026-12-03). It is the contract the server and the CI runner rely on. Change it before changing the behaviour.

## Input (`ReviewInput`)
| Field | Required | Notes |
|---|---|---|
| `systemPrompt` | yes | the agent's prompt; `INJECTION_GUARD` is appended |
| `model`, `llm` | yes | the provider is injected; the core never builds one itself |
| `diff` | yes | `UnifiedDiff`. It is also the grounding source of truth |
| `strategy` | no (`auto`) | `single-pass` · `map-reduce` · `auto` |
| `mapThresholdLines` | no (400) | `auto` maps only when total changed lines > threshold **and** files > 1 |
| `maxRetries` | no (2) | structured-output retries per chunk |
| `skills`, `memory`, `specs`, `callers`, `repoMap`, `prDescription`, `task` | no | optional prompt sections. Omitted = section absent |
| `sessionId`, `onEvent`, `checkCancelled` | no | tracing and cancellation hooks |

## Output (`ReviewOutcome`)
`review` (verdict, derived score, summary, **grounded** findings), `grounding` ("k/n passed"), `dropped[]` (finding + reason), `mode`, `assembly` (the prompt as sent, for the trace), `chunks[]`, `tokensIn`, `tokensOut`, `costUsd` (number \| null), `raw`.

## Rules
- **R1 Grounding:** a finding whose file isn't in the diff is dropped. A non-full-file finding whose `[start_line, end_line]` doesn't intersect a hunk's new-side lines is dropped.
- **R2 Score:** `max(0, min(100, 100 − Σ penalty))`, with penalties CRITICAL 35, WARNING 12, SUGGESTION 3, over kept findings only.
- **R3 Verdict:** the worst verdict over chunks.
- **R4 Cost:** the sum over chunks; `null` if any chunk reports `null`.
- **R5 Fencing:** all author-controlled text is wrapped with `wrapUntrusted` before it reaches the prompt.
- **R6 Purity:** no I/O other than `llm`. No clock or randomness affects the result.

## Acceptance tests
| Rule | Test |
|---|---|
| R1 | `run.test.ts` grounding drop; server `test/grounding.test.ts` |
| R2 | `run.test.ts` score from kept findings |
| R3, map-reduce | `run.test.ts` map-reduce case |
| R4 | server `test/cost.it.test.ts` (a run's cost persisted; a failed run → null) |
| R5 | `prompt.test.ts` |

Known gaps are in [`../Insights.md`](../Insights.md): no direct unit tests for `groundFindings` / `reduceReviews` in this package, and case-sensitive fence escaping.
