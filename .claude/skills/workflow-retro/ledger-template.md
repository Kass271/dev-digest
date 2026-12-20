# Ledger entry template

Copy into `docs/retro/ledger/YYYY-MM-DD-<label>.md`. Keep it under ~250 lines; tables over prose.
Write `unknown (<why>)` for anything not measured, and `est.` on every estimate.

```markdown
---
date: YYYY-MM-DD
label: <label>
workflow: <e.g. specreator → implementation-planner → /implement → pr-self-review>
mode: standard | deep
session: <transcript id, deep only>
window: <start ISO> → <end ISO>
feature: <spec or plan path, if any>
---

# Retro — <label>

## 1. Summary
<3–5 lines: what ran, outcome, total tokens, workflow score, the biggest win and the biggest waste.>

## 2. Tokens
| Agent (type) | Runs | Model | Tokens | Share | Output | Cache hit | Peak ctx | Notes |
|---|---|---|---|---|---|---|---|---|
| main session | 1 | … | … | …% | … | … | … | |
| **total** | | | … | 100% | … | | | |
Trend vs <previous entry>: <total ±%, per agent where it changed a lot>.

## 3. Execution
| # | Agent | Purpose | Started after | Parallel with | Duration | Result |
|---|---|---|---|---|---|---|
Parallelism M9: … · Critical path: … · Human interventions: <planned n, unplanned n> · Rework rounds: …

## 4. Scorecard
| Agent | Effectiveness | Efficiency | Adherence | Handoff | Judgement | Evidence |
|---|---|---|---|---|---|---|
| **workflow** | | | | | | |

## 5. Findings
| ID | Area | Finding | Evidence | Impact |
|---|---|---|---|---|
| F-1 | duplication | … | stats: reads_by_several_agents | tokens |
Areas: tokens · execution · performance · duplication · missing · agent-insight · efficiency.

## 6. Insights by module and agent
### <agent or skill name>
- Worked well: …
- Struggled with: …
- Instruction change suggested: → IMP-n
### Module: <server | client | reviewer-core | e2e | mcp | tooling>
- …

## 7. Proposals
| ID | Type | Target | Change | Evidence | Expected effect | Cost | Priority | Status |
|---|---|---|---|---|---|---|---|---|
| IMP-1 | agent | `.claude/agents/<x>.md` | … | F-1 | −… tokens est. | S | P1 | open |

## 8. Carry-over from earlier retros
| ID (entry) | Change | Status | Evidence of effect |
|---|---|---|---|
or "None (first retro of this workflow type)".

## 9. Data gaps
What could not be measured and why (e.g. "main-session tokens: standard mode", "context compacted before step 3").
```
