---
name: workflow-retro
description: Manual-only retrospective of a multi-agent workflow run (specreator, implementation-planner, /implement, pr-self-review, research fan-outs, any orchestration) — token consumption overall and per agent, which agents ran and in what order, what was hard or easy for each, duplicated context and repeated work, what was missed, agent-specific insights, bottlenecks and handoff waste — then scored findings and concrete, approvable improvement proposals for agents, skills and the workflow, shown in chat and persisted to docs/retro/ledger/. Standard mode uses the current session context; "deep" adds transcript statistics. Run only with /workflow-retro [deep] [label]; never invoked automatically or by another workflow.
disable-model-invocation: true
argument-hint: "[deep] [label]"
---

# /workflow-retro

A retrospective of one workflow run: what it cost, how the agents performed, where tokens and
effort were wasted, what was missed, and what to change so the next run is cheaper and better.
It closes the loop: every run checks whether the proposals of earlier runs were applied and
whether they helped.

Arguments: `$ARGUMENTS` → optional `deep` (Deep Analysis mode) and an optional `label`, the
workflow name used in the ledger file name (e.g. `project-context-implement`). Without a label,
derive one from the feature or the task.

Files in this skill:
- [metrics.md](metrics.md) — metric definitions, data sources per mode, flags, the agent scorecard.
- [ledger-template.md](ledger-template.md) — the ledger entry to write.
- `scripts/retro_stats.py` — deterministic transcript statistics for Deep mode (tests: `test_retro_stats.py`).

## 0. Rules

- **Manual only.** Runs when the user types `/workflow-retro`. No other skill, agent, hook or
  workflow step invokes it or tells Claude to; at most a workflow may *mention* it as an option.
- **Read-only except the ledger.** Write only `docs/retro/ledger/<entry>.md` and append one row to
  `docs/retro/ledger/index.md`. Never edit agents, skills, hooks, code or `Insights.md` during the
  retro: improvements are **proposals** (§4). Applying them is a separate request from the user.
- **Evidence or "unknown".** Every finding cites its evidence: an agent report, a tool result, a
  turn in this session, a stats row, or `path:line`. A number you could not measure is written
  `unknown (<why>)`; an estimate is labelled `est.` and never mixed with measured values.
- **Privacy.** The ledger is committed. No prompt or message text beyond a short paraphrase, no
  secrets, tokens, emails or names; paths outside the repo shortened to `~`. The stats script
  already omits message text.
- **Proportionate.** The retro must cost far less than the run it reviews. Standard mode reads no
  transcript files; Deep mode reads the stats output and only the transcript excerpts a finding
  needs. No subagents unless the user asks.

## 1. Modes and data sources

| | Standard (default) | Deep (`deep`) |
|---|---|---|
| Source | This session's context: the user's messages, agent prompts sent, agent results (with their `<usage>` lines: total_tokens, tool_uses, duration_ms), tool errors, artifacts written | Standard, plus `scripts/retro_stats.py` over the session transcript and every subagent transcript, the run's artifacts (`.claude/work/<feature>/`), `git log`/`git diff --stat` of the run, and earlier ledger entries |
| Tokens | Per subagent from its `<usage>` line (approximate, see metrics.md M1); main session: `unknown` | Measured per agent and per model: fresh input, cache write, cache read, output, cache-hit ratio, peak context |
| Duplication | Judged from the prompts and results seen | Plus measured: files read by several agents, repeated commands, fetches and searches |
| When | Right after the run, same session | The run spanned several sessions, the context was compacted, or the numbers matter (a trend, a budget decision) |

Deep mode command (window = the workflow's first and last timestamps, from the conversation or
the artifacts; omit to cover the whole session):

```
python3 .claude/skills/workflow-retro/scripts/retro_stats.py --session latest \
  --since <ISO> --until <ISO> --out <scratchpad>/retro
```

For a run in another session, pass `--session <id>` (the transcript stem); the user names it or
it is the session whose `.claude/work/<feature>/` artifacts match. If the context was compacted,
say which parts of the run are covered only by the stats.

## 2. Procedure

1. **Scope.** Name the workflow, its goal, its start and end, the agents and skills involved, and
   the mode. If more than one workflow ran in this session, ask which one (or all).
2. **Collect.** Standard: list every agent invocation in order from the context (type, purpose,
   model, background or not, result, usage). Deep: run the script, read `stats.md`, and map the
   rows to the invocations.
3. **Previous runs.** Read `docs/retro/ledger/index.md` and the latest entry for the same workflow
   type. Note its open proposals (`IMP-n`) and compare the key numbers (trend).
4. **Analyse** the seven areas in §3, using the metrics and flags in metrics.md.
5. **Score** each agent with the scorecard (metrics.md §3), and the workflow as a whole.
6. **Recommend** (§4): proposals with evidence, expected effect and cost; status updates for the
   earlier proposals.
7. **Persist** the ledger entry (§5) and append the index row.
8. **Present** the chat summary (§6). Ask which proposals to apply; do not apply any yourself.

## 3. Analysis areas

Each finding: `F-n [area] <finding> — evidence: … — impact: tokens | quality | time | risk`.

1. **Token consumption.** Total and per agent and model; the top three consumers and why; cache-hit
   ratio; peak context against the model's window; tokens per delivered unit (per AC, per changed
   file). Flag the agents in metrics.md §2.
2. **Agent execution.** How many agents, which types, the order and the parallelism (which ran
   together, which waited); resumes; agents that were planned in the workflow but skipped, and
   agents that ran but were not needed.
3. **Agent performance.** Per agent: what it finished cleanly and fast; where it struggled
   (retries, tool errors, clarification requests, maxTurns reached, a result that needed rework or
   was rejected); whether it followed its prompt rules (scope, read-only, output format).
4. **Information duplication.** The same context pasted into several prompts; the same files read
   by several agents; the same research or test suite run twice; two agents owning the same
   responsibility (e.g. two test writers, three reviews of one diff); instructions repeated in an
   agent prompt and its skill.
5. **Missing information.** Requirements, edge cases, constraints or activities nobody covered:
   gaps found late (by the verifier, a reviewer, the gate, the user), questions the user had to
   answer that an earlier agent should have asked, artifacts a later agent needed but did not get.
   Note **where** in the chain it should have been caught.
6. **Agent-specific insights.** For each agent, skill or hook: what in its instructions caused a
   good or bad outcome, a rule that is missing, ambiguous or never used, a responsibility that
   belongs elsewhere, a model that is too strong or too weak for the work. Group by agent and by
   module (server, client, reviewer-core, e2e, mcp, tooling).
7. **Workflow efficiency.** Bottlenecks on the critical path, handoffs that lost or re-sent
   information, steps that could run in parallel, invocations that could be skipped or merged,
   human waiting points, and the concrete token savings each change would bring.

## 4. Recommendations

Every recommendation is a proposal the user can approve one by one:

```
IMP-n [agent | skill | workflow | hook | docs] <target file or agent> — <change in one sentence>
  evidence: F-n, F-m · expected effect: <tokens est. | quality | time> · cost: S|M|L · priority: P1|P2|P3
```

- Prefer changes that remove work (skip, merge, narrow scope, smaller handoff) over adding rules.
- One target per proposal, so it can be applied and measured on its own.
- A proposal that changes an agent's responsibilities names the other agents affected.
- **Carry-over.** For each open `IMP-n` from earlier ledger entries: `done (helped | no effect |
  worse — evidence)`, `still open`, or `dropped (reason)`. This is the feedback loop: a proposal
  is only finished when a later run shows its effect.

## 5. Ledger

- **Entry:** `docs/retro/ledger/YYYY-MM-DD-<label>.md` from [ledger-template.md](ledger-template.md).
  If the name exists, add `-2`, `-3`. Entries are never rewritten later, except to fill in the
  carry-over status of their proposals.
- **Index:** append one row to `docs/retro/ledger/index.md`: date, label, mode, agents, total
  tokens (or `unknown`), workflow score, proposals opened / closed, entry link.
- **Module and agent insights** go in the entry's "Insights by module and agent" section, not in
  the module `Insights.md`. A code-level insight about a module (a bug, a contradiction in the
  code) is reported to the user, who may record it with the `engineering-insights` skill.

## 6. Chat output

Show, in this order and briefly:
1. One line: workflow, mode, agents run, total tokens (measured or `unknown`), workflow score.
2. Token table: per agent type (runs, tokens, share) — top consumers first.
3. Execution order (one line per agent, `‖` for parallel ones).
4. The three to six most important findings.
5. Proposals by priority, and the carry-over status of earlier ones.
6. The ledger path, and the question: "Which proposals should I apply?"
