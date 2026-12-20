# Retro metrics, flags and scorecard

Std = available in Standard mode; Deep = needs `retro_stats.py`, artifacts or git. Anything not
available is reported `unknown (<why>)`.

## 1. Metrics

### Cost
| ID | Metric | Definition | Mode |
|---|---|---|---|
| M1 | Tokens per agent | Deep: fresh input + cache write + cache read + output, summed over the agent's turns (each streamed message counted once). Std: the `total_tokens` from the agent's `<usage>` line, which is roughly its final context size, **not** the cumulative processed tokens; label it "approx." | Std (approx.) · Deep |
| M2 | Session total and share | Sum of M1 over the main session and all subagents; each agent's share in % | Deep |
| M3 | Output tokens | Generated tokens per agent: the most expensive kind, and the best proxy for "work done" | Deep |
| M4 | Cache-hit ratio | cache read ÷ (fresh input + cache write + cache read) | Deep |
| M5 | Peak context | Largest prompt in one turn, per agent; compare with the model's window | Deep |
| M6 | Tokens per delivered unit | M2 ÷ acceptance criteria verified PASS; also ÷ changed files (`git diff --stat`) | Deep |
| M7 | Model mix | Tokens by model; Opus share on mechanical work (splitting, collecting evidence, summarising) | Std · Deep |

### Flow
| ID | Metric | Definition | Mode |
|---|---|---|---|
| M8 | Agents run | Count by type; planned-but-skipped and run-but-unneeded agents | Std |
| M9 | Order and parallelism | Launch order; parallelism = sum of agent durations ÷ wall-clock of the run (1.0 = fully sequential) | Std (durations) · Deep |
| M10 | Critical path | The chain of steps that set the wall-clock time; the longest single step | Std · Deep |
| M11 | Human interventions | User answers, approvals, corrections and restarts during the run; split into planned (approval gates) and unplanned | Std |
| M12 | Rework rounds | Fix rounds after the verifier or reviewers; agents re-run on the same task | Std |
| M13 | Handoff size | Bytes or tokens of each artifact passed between agents (plan, ledger, Context pack, reports); against the budgets in the agents README | Std · Deep |

### Quality
| ID | Metric | Definition | Mode |
|---|---|---|---|
| M14 | First-pass yield | Share of agent results accepted without rework or a re-run | Std |
| M15 | Verifier pass rate | Plan items PASS ÷ all items at the first plan-verifier run | Std |
| M16 | Escaped defects | Issues found by a later stage (reviewer, gate, CI, user) that an earlier stage owned; by the stage that should have caught them | Std |
| M17 | Clarification rate | "Clarification needed" / blocking-question returns per agent; good when they prevented rework, bad when the answer was in the input | Std |
| M18 | Tool error rate | Tool calls that returned an error ÷ all tool calls, per agent | Deep |
| M19 | Rule adherence | Breaches of an agent's prompt rules: writing outside its scope, wrong output format, running forbidden commands, ignoring the token budget rules | Std · Deep |
| M20 | Duplication | Files read by several agents, repeated commands (test suites), repeated fetches and searches, context pasted into several prompts | Std (judged) · Deep (measured) |

### Learning loop
| ID | Metric | Definition | Mode |
|---|---|---|---|
| M21 | Trend | M2, M12, M14, M15 against the last entry of the same workflow type | Std (ledger) |
| M22 | Proposal follow-through | Earlier `IMP-n` done ÷ opened, and how many of the done ones showed an effect | Std (ledger) |

## 2. Flags (look closer when one fires)

| Flag | Fires when |
|---|---|
| Heavy agent | One agent's share of M2 > 40 %, or its M1 > 2× its last ledger value |
| Cold cache | M4 < 0.6 for an agent with ≥ 5 turns (prompts change between turns, or large late reads) |
| Context pressure | M5 > 60 % of the model's window, or the session compacted during the run |
| Wrong model | Opus on mechanical work, or Sonnet or Haiku on a step that needed rework because of reasoning errors |
| Re-reading | The same file read by ≥ 3 agents, or the same agent reading it ≥ 3 times |
| Re-running | The same test suite or command run ≥ 3 times with no code change in between |
| Overlap | Two agents produce the same kind of output for the same diff (e.g. two reviews applying the same skills) |
| Late gap | A requirement or edge case first surfaces at the verifier, a reviewer, the gate or the user |
| Idle wait | An agent waits for one that could have run in parallel, or the user waits for an avoidable step |
| Stuck agent | maxTurns reached, ≥ 3 tool errors in a row, or a result that says it could not finish |

## 3. Scorecard (1–5, with one line of evidence each)

Per agent:
| Criterion | 5 means |
|---|---|
| Effectiveness | Delivered everything it was asked for; nothing reworked |
| Efficiency | Tokens and turns fit the size of the task; no avoidable reads or re-runs |
| Adherence | Followed its prompt rules, scope and output format |
| Handoff | Its output was enough for the next agent, with nothing missing or extra |
| Judgement | Asked when it should have, decided when it could, flagged real risks only |

Workflow: the same five criteria, applied to the run as a whole (Handoff = across all agents;
Judgement = the orchestrator's choices: which agents, which mode, which model). The workflow
score is the rounded mean; any criterion at 1 or 2 must have a proposal.
