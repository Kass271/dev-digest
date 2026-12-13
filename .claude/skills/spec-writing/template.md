# Spec template

Copy the frontmatter from [SKILL.md §2](SKILL.md#2-frontmatter). Sections marked **(req)** are
always present. **(cond)** sections apply when their condition holds; otherwise write
`n/a — <reason>` instead of deleting them, so a reader sees the question was considered.

## Why this structure

General SDD practice, adapted to what this repo's specs and `Insights.md` show goes wrong.

| Section | Practice it comes from | Why DevDigest needs it |
|---|---|---|
| Context, Goals / Non-goals | Google design docs | Every existing spec has "Goal" and "Out of scope"; non-goals stop scope creep |
| Current state (verified) + Corrections to the brief | repo practice (`run-cost`, `skills`, `mcp` plan §0) | Briefs were wrong about the code before; facts need `path:line` |
| User stories P1–P3 + Independent test | GitHub Spec Kit | Lets the implementation-planner ship the P1 slice first; each story is demoable (`feature-demo-pr`) |
| FR in EARS + `[NEEDS CLARIFICATION]` | Kiro / EARS, Spec Kit | One requirement per sentence, with a trigger and a response; gaps stay visible, not guessed |
| NFR with measure **and method** | ISO 25010 categories, `mcp` plan §7.2 budgets | Budgets were only useful once they were measured (`mcp/Insights.md`, tools/list size) |
| Key entities & data | Spec Kit "Key Entities" | What the data means and how it lives (backfill, retention); tables and migrations are the implementation-planner's job |
| One spec per feature; cross-module specs in `docs/specs/` with a Module breakdown | Spec Kit (one spec per feature) | Client and server specs of one feature disagreed on a limit (`client/Insights.md` 2026-12-02); one file cannot disagree with itself |
| Contracts, errors, limits — one source | API-first design | `@devdigest/shared` exists twice; consumers (`mcp/`, `e2e/`) break silently |
| Inline `[OPEN Q-n]` / `[ASSUMPTION A-n]` / `[PROPOSAL P-n]` | Spec Kit `[NEEDS CLARIFICATION]` | Only blocking questions stop the writing; the rest is reviewed in place, next to the text it affects |
| Workflow & communication diagrams + contracts | Kiro design.md, C4 / sequence diagrams | Shows which module or service is responsible for what and how they talk, without fixing classes or files; a spec that prescribed the layer got it wrong (`reviewer-core/Insights.md`) |
| UX states + state ownership + error display | repo practice (`client/Specs/skills.md` §6) | A draft was lost on tab switch; errors were toasted twice (`client/Insights.md`) |
| AC Given/When/Then + test level | BDD, Spec Kit, [TESTING.md](../../../TESTING.md) | Tests run deterministically (LLM, GitHub and git are stubbed); each AC names its suite |
| Success criteria SC | Spec Kit | Tech-agnostic outcome, not a test: "user sees cost before opening the PR" |
| Decisions (ADR-lite) | ADR (Nygard) | Every spec here keeps a Decisions table; record the options that were rejected |
| Deviations (as implemented) | repo practice (`intent-layer`) | The code deviated from `run-cost` silently (`server/Insights.md` 2026-11-29) |
| No implementation details | Spec Kit / Kiro split (spec → design → tasks) | The `implementation-planner` owns layers, files, schema and steps; old specs mixed the two and went stale |
| Sources register + Traceability matrix (source → goal → story → FR/NFR → AC → verification) | requirements traceability (ISO/IEC/IEEE 29148) | A reviewer can see why each requirement exists and where it came from; orphans and invented requirements show up |
| Verification method per requirement (test · measurement · inspection · demonstration) | systems-engineering verification methods (IADT) | Not everything is a unit test: budgets need measuring, copy and "never logged" rules need inspection |
| `YYYY-MM-DD-<feature>.md` file names, English | team convention | Specs sort by date and are easy to tell apart; one language for every reader and agent |

## Spec — `<module>/Specs/YYYY-MM-DD-<feature>.md` (one module) or `docs/specs/YYYY-MM-DD-<feature>.md` (cross-module)

Written in English (SKILL.md §4).

The same template for both. A cross-module spec adds §4a Module breakdown and the Module column in §6; a single-module spec writes `n/a — single module` there.

```markdown
# <Feature>

> Scope: <module | cross-module: server, client> · Design sources: <text · Figma URL + frame · repo · code path>

## 0. Sources (req)
Everything a requirement can be traced back to. The frontmatter `design:` list matches it.
| ID | Type (request · text · Figma · code · repository · research · user decision) | Reference (URL, path, frame, message) | Version / date read |
|---|---|---|---|
| SRC-1 | request | feature request from the user, 2026-12-13 | 2026-12-13 |
| SRC-2 | Figma | <file URL> — frames "PR list", "PR detail" (exports passed by the main session) | 2026-12-13 |

## 1. Context (req)
The problem in 2–4 sentences, who has it, and why now. Link the request or roadmap item.

## 2. Goals / Non-goals (req)
Goals are the business objectives the feature serves. Every goal is measured by a success criterion (§14).
| ID | Goal (business objective) | Source | Measured by |
|---|---|---|---|
| G-1 | Users can control review spend | SRC-1 §1 | SC-001 |
- Non-goal: … (explicitly not built; a reason if it is not obvious)

## 3. Definitions (req)
| Term | Meaning (one meaning per term, used consistently) |

## 4. Current state — verified (req)
- <fact> — `path:line`
- Already present in code vs only in the design: …
### Corrections to the brief or design (cond: the input contradicts the code)
| Input says | Code says (`path:line`) | Consequence |

## 4a. Module breakdown (cross-module only)
| Module | Owns in this feature | Consumes | FRs |
|---|---|---|---|
| server | … | … | FR-001, FR-003 |
End-to-end flow across modules: a Mermaid sequence diagram.
Rollout order and compatibility: migration first, both `@devdigest/shared` copies, `mcp/` and `e2e/` consumers, seed data.

## 5. User stories (req)
### US-1 <title> (P1)
As a <role>, I want <capability>, so that <outcome>.
- **Goal:** G-1 · **Source:** SRC-n §
- **Why P1:** …
- **Independent test:** how this story alone is demonstrated and tested.
- **Scenarios:** AC-1, AC-2

## 6. Functional requirements (req)
EARS, one behaviour per row, MUST/SHOULD/MAY. Unknowns are marked inline (SKILL.md §4):
`[NEEDS CLARIFICATION Q-n]` blocks `in-review`; `[OPEN Q-n]` (with its default), `[ASSUMPTION A-n]`
and `[PROPOSAL P-n]` do not.
| ID | Requirement (EARS) | Module (cross-module only) | Story / goal | Source | Verified by |
|---|---|---|---|---|---|
| FR-001 | WHEN a review run finishes THE SYSTEM SHALL store its cost in USD | server | US-1 | SRC-1 §2 | AC-1 |
| FR-002 | THE PR list SHALL show each PR's total cost [OPEN Q-2: rounding — default 2 decimals] | client | US-1 | SRC-2 "PR list" | AC-2 |
Source: `SRC-n` + §/frame/line, `D-n`, `RQ-n`, or `derived: FR-x`. No source → it is an `[ASSUMPTION A-n]`.

## 7. Non-functional requirements (req)
Go through every category in the analysis checklist §5a. Each NFR has a threshold and a verification method.
| ID | Category | Requirement | Threshold | Verification (method · conditions · observable) | Source / goal |
|---|---|---|---|---|---|
| NFR-001 | Security / tenancy | A user never sees another workspace's runs | 0 rows from another workspace | Test, integration: two workspaces seeded; reading the other's run returns 404 | SRC-1 · G-1 |
| NFR-002 | Performance | The PR list with cost stays responsive | p95 ≤ 300 ms for 100 PRs × 20 runs | Measurement: local stack, seeded data, 20 requests | derived: FR-002 |
**Considered, not applicable:** <category — reason>, …

## 8. Key entities & data (cond: the feature stores or changes data)
| Entity | Represents | Key attributes (type, nullability) | Relations |
Data lifecycle: what happens to existing data (backfill behaviour), retention, deletion. How it is
stored (tables, columns, migrations) is left to the implementation-planner.

## 9. Contracts & module interaction (req when another module or an external system is involved)
### 9.1 Interfaces
| ID | Direction | Interface | Request | Response | Owner (module that defines it) |
|---|---|---|---|---|---|
| IF-1 | client → server | `GET /api/…` | … | … | shared contract (server + client) |
API and interface contracts belong here: endpoint or tool name, fields, types, nullability, errors.
### 9.2 Errors
| Code / status | When | User-visible message (i18n key) | Displayed as (inline / banner / toast) | Retry? |
### 9.3 Limits & constants (single source within this spec)
| Name | Value | Enforced in | Also shown in |
### 9.4 Consumers & compatibility
Other consumers of the interface (`mcp/` tools, `e2e/` flows, the CI eval), old rows, old clients.

## 10. Workflow & communication (req)
- **Workflow:** a Mermaid flowchart or state diagram of the user or system workflow when it has
  more than 3 steps or more than 2 states.
- **Communication between modules and services:** a Mermaid sequence diagram (client, server,
  reviewer-core, LLM provider, GitHub, `mcp/`), with the interface IDs from §9 on the arrows.
- **Responsibilities:** which module or service is responsible for each behaviour, not which
  class, file or layer implements it.
- **Not here:** layers, files, classes, hooks, query keys, database tables and migrations, libraries,
  step order. Those are the implementation-planner's job.
### Alternatives considered (cond: more than one reasonable behaviour or contract)
| Option | Pros | Cons | Chosen? |

## 11. UX & states (cond: UI module)
| Screen / component | State (loading · empty · error · partial · stale · success) | What the user sees | Design ref |
- **State ownership:** where unsaved or edited state lives and what survives tab or route changes.
- **Copy:** the user-facing text, in English; all of it must be translatable.
- **Accessibility:** keyboard path, focus, labels, contrast.
- **Deviations from the design:** what changes and why (each is a `P-n` the user accepted).

## 12. Edge cases (req)
| ID | What happens when … | Expected behaviour | Source | Verified by |

## 13. Acceptance criteria & verification (req)
How a reader can tell each requirement is met. Observable outcomes and the data needed, never test
files, mocks or tools (SKILL.md §4 "Verification guidance").
### 13.1 Acceptance criteria (method: test)
| ID | Given / When / Then (concrete values) | Proves | Level |
|---|---|---|---|
| AC-1 | Given a PR with 2 done runs costing $0.01 and $0.02, When the PR list loads, Then the cost cell shows "$0.03" | FR-001, FR-002, US-1 | client unit |
Levels as in TESTING.md: unit · integration (real Postgres) · e2e flow (seeded, no live LLM).
External services (LLM, GitHub, git) are stubbed: an AC must not need a live call.
### 13.2 Other verification (measurement · inspection · demonstration)
| ID | Verifies | Method | Conditions / data | Observable outcome (pass when …) |
|---|---|---|---|---|
| V-1 | NFR-002 | Measurement | local stack, 100 PRs × 20 runs seeded | p95 of 20 list requests ≤ 300 ms |
| V-2 | US-1 independent test | Demonstration | seeded PR with 2 runs | the user sees "$0.03" in the list without opening the trace |

## 14. Success criteria (req)
| ID | Measurable outcome (tech-agnostic) | Goal | How measured |
| SC-001 | A user can tell a review's cost without opening the trace | G-1 | demonstration V-2 |

## 15. Assumptions (req)
| ID | Assumption | Where used | Confirmed? |
Each `[ASSUMPTION A-n]` marker in the text has a row here.

## 15a. Proposals (req; may be empty)
| ID | Proposal | Why | Cost (S/M/L) | Status (open / accepted / ~~rejected~~ + reason) |
Each `[PROPOSAL P-n]` marker in the text has a row here. An accepted proposal becomes an FR/NFR.

## 16. Decisions (req)
| ID | Question / proposal | Decision | Consequence | By | Date |

## 17. Open questions (req; at `in-review` only non-blocking ones remain)
| ID | Question | Blocking? | Default applied (non-blocking) | Options + recommendation |

## 18. Risks (req)
| Risk | Likelihood / impact | Mitigation |

## 19. Deviations — as implemented (filled after implementation)
| Spec item | Implemented as | Why | Accepted by |

## 20. Revision log (req)
| Rev | Date | Status | Change |

## 21. Traceability matrix (req)
One row per FR, NFR and EC. It must agree with the sections above (final self-check, SKILL.md §6).
| Requirement | Source | Goal | Story | Interfaces | Verified by | Method |
|---|---|---|---|---|---|---|
| FR-001 | SRC-1 §2 | G-1 | US-1 | IF-1 | AC-1 | test (server integration) |
| NFR-002 | derived: FR-002 | G-1 | US-1 | IF-1 | V-1 | measurement |
```

## Traceability rules

- Backward: requirement → source (`SRC-n`, `D-n`, `RQ-n`, `derived: <ID>`) and → story → goal.
- Forward: requirement → AC or V-n → test level or method; goal → SC-n.
- No orphans in either direction (SKILL.md §4 "Traceability").
- The implementation-planner copies the AC and V IDs into its Verification ledger, so the chain
  continues to the tests and the plan-verifier's verdicts.
