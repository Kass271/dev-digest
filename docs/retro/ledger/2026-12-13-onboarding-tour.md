---
date: 2026-12-13
label: onboarding-tour
workflow: /implement (full tier, Multi-Agent) → /pr-self-review ×3 with two fix rounds
mode: standard
session: unknown (standard mode)
window: unknown (standard mode, no timestamps collected)
feature: docs/specs/2026-12-13-onboarding-tour.md · .claude/work/2026-12-13-onboarding-tour/plan.md
---

# Retro — onboarding-tour

## 1. Summary
Six build tasks, gate C, two reviewers, one fix round, closure and docs, then three self-review rounds.
Outcome: PASS on `643bafb` (0 CRITICAL, 0 HIGH, 4 MEDIUM). 41 subagents, 3.68M tokens approx. (final
context sizes, main session unknown), workflow score 3/5. Biggest win: all six build tasks accepted
first time. Biggest waste: self-review took 59% of subagent tokens over three full rounds.
Specreator and planner ran in an earlier session and are not counted.

## 2. Tokens
Approximate: each figure is the agent's `<usage>` total, roughly its final context, not processed tokens.

| Agent (type) | Runs | Model | Tokens (approx.) | Share | Notes |
|---|---|---|---|---|---|
| self-review reviewers (general-purpose) | 24 | Sonnet (session default) | 2.17M | 59.0% | rounds 0.88M, 0.64M, 0.65M |
| implementer | 10 | Sonnet | 0.86M | 23.4% | 6 build, 4 fix |
| plan-verifier | 2 | Sonnet | 0.24M | 6.6% | |
| architecture-reviewer | 2 | Sonnet | 0.17M | 4.7% | |
| security-reviewer | 2 | Sonnet | 0.13M | 3.5% | |
| doc-writer | 1 | Sonnet | 0.10M | 2.7% | 33 tool calls |
| main session | 1 | Sonnet 5.5 | unknown (standard mode) | — | |
| **total (subagents)** | 41 | | 3.68M | 100% | |

Trend vs project-context: not comparable (that entry is deep mode, cumulative tokens).

## 3. Execution
| # | Agent | Result |
|---|---|---|
| 1 | T1 ‖ T3a | both accepted |
| 2 | T2 ‖ T3b, then T5 (started before T2 ended) | all accepted |
| 3 | T4 | accepted; reported a symlink gap (EC-24) |
| 4 | plan-verifier gate C | 64/78 PASS, 0 MISSING |
| 5 | architecture ‖ security | 2 HIGH, 6 MEDIUM |
| 6 | server fix ‖ client fix | accepted |
| 7 | two re-reviews ‖ verifier closure | 68/78 PASS |
| 8 | doc-writer | accepted |
| 9 | self-review round 1 (8), then 2 resumes | 0/1/8 |
| 10 | server fix ‖ client fix | accepted; introduced 1 HIGH |
| 11 | self-review round 2 (8) | 0/1/4 |
| 12 | three fixes in the main session, commit | — |
| 13 | self-review round 3 (8) | 0/0/4 |

Parallelism M9: unknown (no wall clock). Sum of /implement agent durations: ~29 min.
Critical path est.: T1 → T2 → T4 → gate C (~15 min). First-pass verifier rate M15: 82%.
Human interventions: planned 1 (approval and tier); unplanned during the build 0, later several
decisions (which findings to fix, commit, branch). Fix rounds: 1 in /implement, 2 after self-review.

## 4. Scorecard
| Agent | Eff. | Effic. | Adh. | Handoff | Judg. | Evidence |
|---|---|---|---|---|---|---|
| implementer | 4 | 4 | 5 | 5 | 4 | useful hand-off notes; one fix introduced the nested-dialog HIGH |
| plan-verifier | 5 | 4 | 5 | 5 | 5 | caught weak tests behind AC-2 and AC-6; judged the spec deviation |
| security-reviewer | 5 | 5 | 5 | 5 | 4 | found the unchecked `#` comment and the leftover zsh risk |
| architecture-reviewer | 4 | 5 | 5 | 5 | 4 | 1 HIGH confirmed; no false positive |
| doc-writer | 4 | 3 | 5 | 4 | 4 | fixed a stale env var name; missed one stale intro line |
| self-review agents | 4 | 2 | 4 | 4 | 3 | three rounds; several reviewed a guessed file list in round 1 |
| **workflow** | 4 | 2 | 4 | 3 | 3 | F-1, F-2, F-3, F-6 |

## 5. Findings
| ID | Area | Finding | Evidence | Impact |
|---|---|---|---|---|
| F-1 | tokens | Every fix or commit invalidates the whole report, so three full rounds ran; the third found no HIGH or CRITICAL | 24 reviewer usage lines, report counts | tokens |
| F-2 | performance | Orchestrator's list-writing script crashed before writing and its output was not checked; reviewers started without file lists, one UI chunk was at first not reviewed, two agents were resumed | reviewer hand-backs of round 1 | quality, tokens |
| F-3 | agent-insight | A self-review fix changed the shared Drawer and broke Escape in nested pop-ups | useDialogFocus finding, round 2 | quality |
| F-4 | missing | Neither spec nor plan treated model text that users paste into a shell as a threat; found by security review, and the fix now departs from spec §3 | SR-1, FX-16 | quality |
| F-5 | missing | The plan's contained-read step did not require refusing symlinks, against the spec's no-`.env` rule; found by the implementer | T4 report, EC-24 | quality |
| F-6 | agent-insight | Review reuse drops security for files the SDD reviewers never got, and the Markdown-only scope refresh attests unread content | self-review round 3, two MEDIUM | risk |
| F-7 | execution | The committed verification summary omitted the full verifier reports (git-ignored) and went stale after later fixes; the user had to ask | checklist review | risk |
| F-8 | missing | No stage ran e2e or loaded the page; the verifier was told not to migrate, and nobody else owned it | verify-2, AC-30 | quality |
| F-9 | tooling | The insights guard blocked a pure append because the entry text quoted a delete command | hook error, 1 retry | tokens |
| F-10 | efficiency | Each agent completion arrived twice (hand-back and notification), costing a turn with no work | session, both runs | tokens |
| F-11 | execution | Disjoint ownership and input-ready waves worked: no conflict, no build task re-run | T1–T5 reports | — (good) |

## 6. Insights by module and agent
### /implement
- Worked well: notes and deviations all got a Fix list row.
- Struggled with: manual checks have no owner. → IMP-13
### /pr-self-review
- Worked well: deterministic checks first; verify pass before the verdict.
- Struggled with: full re-runs, chunk file lists made by hand. → IMP-8, IMP-9
### /pr-review-fix
- Instruction change suggested: → IMP-10
### specreator
- Instruction change suggested: → IMP-11
### Module: server
- A realpath containment check does not stop an in-repo link to another in-repo file.
### Module: client
- A document-level key handler in a shared dialog affects every nested dialog.
### Module: tooling
- The append-only guard matches command text, not the file operation. → IMP-15

## 7. Proposals
| ID | Type | Target | Change | Evidence | Expected effect | Cost | Priority | Status |
|---|---|---|---|---|---|---|---|---|
| IMP-8 | skill | .claude/skills/pr-self-review/SKILL.md | Re-run mode: review only files changed since the last report and carry the other findings, stating so in the report | F-1 | −1M tokens est. per run like this | M | P1 | open |
| IMP-9 | skill | .claude/skills/pr-self-review/scripts/route.py | Write one file list per chunk; prompts pass that path and a reviewer stops if it is missing | F-2 | quality, tokens | S | P1 | open |
| IMP-10 | skill | .claude/skills/pr-review-fix/SKILL.md | A fix in a shared primitive lists its consumers and tests the nested or shared case | F-3 | quality | S | P2 | open |
| IMP-11 | skill | .claude/skills/spec-writing/analysis-checklist.md | Add two checks: model text that users execute, and file allowlists bypassed by symlinks | F-4, F-5 | quality | S | P2 | open |
| IMP-12 | skill | .claude/skills/implement/SKILL.md §4, pr-self-review SKILL.md §3 | scope.json records the reviewed files; reuse drops security and architecture skills only for those | F-6 | quality, risk | M | P1 | open |
| IMP-13 | skill | .claude/skills/implement/SKILL.md §4 | Hand-over runs e2e hermetic and loads each new page, or lists them as not run | F-8 | quality | S | P2 | open |
| IMP-14 | skill | .claude/skills/implement/SKILL.md §4 | Commit the full verifier reports and refresh the summary after any later fix round | F-7 | audit trail | S | P2 | open |
| IMP-15 | hook | .claude/hooks/insights-guard.py | Judge the operation on the file, not words inside an appended text | F-9 | tokens | S | P3 | open |

## 8. Carry-over from earlier retros
| ID (entry) | Change | Status | Evidence of effect |
|---|---|---|---|
| IMP-1 (project-context) | Refresh scope.json after Markdown-only changes | done (helped, with a new risk) | reuse mode held in round 1; see F-6 → IMP-12 |
| IMP-2 | Every risk note gets a Fix list row | done (helped) | rows FX-7, FX-13, FX-14; no note came back as a HIGH |
| IMP-3 | Larger self-review chunks | done (helped) | 8 reviewers per round, was 12 |
| IMP-4 | Save reviewer output in full, commit a summary | done (partly) | reports saved in full; see F-7 → IMP-14 |
| IMP-5 | Bound untrusted text into synchronous calls | done (helped) | plan had a timing test (V-2); no stall found |
| IMP-6 | Index for every foreign key | done (not exercised) | no schema change in this plan |
| IMP-7 | Doc-writer works from reports | done (helped on tool calls) | 33 tool calls, was 47 |

## 9. Data gaps
- Main-session tokens, cache-hit ratio and peak context: standard mode.
- Subagent tokens are final context sizes, so they understate processed tokens.
- Wall clock and parallelism: no timestamps collected.
- Specreator and implementation-planner: earlier session.
- Savings are estimates.
