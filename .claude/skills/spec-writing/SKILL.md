---
name: spec-writing
description: How DevDigest writes Spec-Driven Development (SDD) specifications — placement (single-module specs in `<module>/Specs/`, cross-module specs in `docs/specs/`), frontmatter and status lifecycle (draft → in-review → approved → implemented / superseded), the spec template, inline markers for open questions, assumptions and proposals, the analysis checklist (gaps, edge cases, inconsistencies, module interaction, NFRs, UX, improvements), traceability to sources and goals, verification guidance, the input-needed round format (research requests + blocking questions) and the mandatory final self-check. Use when writing, reviewing or revising a spec, when deciding whether a spec is ready to plan from, or when the specreator agent runs.
---

# Spec writing (SDD)

A spec says **what** a feature does and **why**, with testable acceptance criteria, workflow and
communication diagrams, and interface contracts. It never says **how** it is implemented.

**Workflow:** `specreator` writes the spec → the user approves it (optionally while the
`implementation-planner` checks an `in-review` spec in feasibility mode) → the
`implementation-planner` takes the approved spec as its input and produces the implementation
plan. After the user approves the plan, `/implement` (the `implement` skill) takes over.

Files in this skill:
- [template.md](template.md) — the spec structure to copy.
- [analysis-checklist.md](analysis-checklist.md) — how to read design sources and what to challenge.

## 1. Placement

**One feature, one spec file.**

| Feature affects | Where | `scope` in frontmatter |
|---|---|---|
| One module | `<module>/Specs/YYYY-MM-DD-<feature>.md` (`server`, `client`, `reviewer-core`, `e2e`, `mcp`, or a new module's own `Specs/`) | the module name |
| Two or more modules | `docs/specs/YYYY-MM-DD-<feature>.md` | `cross-module` |

- `docs/specs/` holds **only** cross-module specs (see its README). Module-specific specs stay in
  their module's `Specs/`.
- A cross-module spec covers every module in one file. Its "Module breakdown" section says what
  each module owns, and its FR table has a Module column. Module specs are not duplicated.
- If a single-module feature grows to touch a second module, move the spec to `docs/specs/` in a
  new revision and leave a one-line pointer file in the old place only if other docs link to it.
- **File name:** `YYYY-MM-DD-<feature>.md`, e.g. `docs/specs/2026-12-12-pr-run-history.md`. The date is
  the day the spec was created and never changes across revisions (`updated:` tracks changes).
  `<feature>` is a meaningful kebab-case name of 2–5 words: `pr-run-history`, not `feature-1` or
  `spec`. Check the folder first, so two specs never share a name.
- Specs written before this convention keep their names.
- Never put code-level steps (file-by-file edits) in a spec. That is the implementation-planner's job.

## 2. Frontmatter

```yaml
---
title: <Feature>
feature: <kebab-case feature name, as in the file name without the date>
created: YYYY-MM-DD               # same date as the file name
scope: server | client | reviewer-core | e2e | mcp | cross-module | <new module>
modules: [server, client]        # every module touched; one entry for a single-module spec
status: draft
revision: 1
author: specreator
design: [<each design source: text, Figma URL + frame, repo path or URL, code path>]
related: [<other specs or docs this depends on>]
updated: YYYY-MM-DD
---
```

`author: specreator` marks a spec the agent may edit. Specs without it (written by people or by
earlier labs) are read-only to the agent. This is a prompt rule; no hook enforces it.

## 3. Status lifecycle

```
draft ──► in-review ──► approved ──► implemented
  ▲            │            │
  └────────────┘            └──(any change)──► in-review
                         superseded (replaced by a newer spec; set by a human)
```

| Status | Meaning | Who sets it |
|---|---|---|
| `draft` | Being written, or a blocking question is open | specreator |
| `in-review` | No blocking question; final self-check (§6) passed; non-blocking items may remain open with defaults | specreator |
| `approved` | The human accepted it, including the defaults of any still-open non-blocking items | **human only** |
| `implemented` | plan-verifier's closure run shows an all-PASS Spec coverage table for it | human |
| `superseded` | Replaced; add `superseded_by:` | human |

Rules:
- The agent never writes `approved`, `implemented` or `superseded`.
- Editing an `approved` spec means a new revision: bump `revision`, set `in-review`, add a Revision log row.
- The implementation-planner refuses a spec whose status is not `approved` or that still has a
  `[NEEDS CLARIFICATION]` marker, and sends spec problems back as "Spec feedback" instead of
  changing the spec.

## 4. Writing rules

- **IDs.** `SRC-n` sources, `G-n` goals (business objectives), `US-n` user stories, `FR-001` functional, `NFR-001` non-functional, `IF-n` interfaces,
  `EC-n` edge cases, `AC-n` acceptance criteria, `V-n` other verifications, `SC-001` success criteria, `Q-n` questions,
  `A-n` assumptions, `P-n` proposals, `D-n` decisions, `RQ-n` research requests. IDs are stable across revisions: never
  renumber; retire with ~~strikethrough~~ and a reason.
- **Inline markers.** Put the marker in the sentence or table row it affects, and list the item in
  its section with the details:

  | Marker | Meaning | Blocks `in-review`? | Listed in |
  |---|---|---|---|
  | `[NEEDS CLARIFICATION Q-n]` | Blocking: cannot be specified without an answer | **yes** | Open questions (Blocking = yes) |
  | `[OPEN Q-n]` | Non-blocking question; the text states the default being applied | no | Open questions (with default) |
  | `[ASSUMPTION A-n]` | A fact taken as true without confirmation | no | Assumptions |
  | `[PROPOSAL P-n]` | A suggested improvement, not yet a requirement | no | Proposals |

  When the user answers, the marker is removed and the item moves to Decisions.
- **User stories are prioritised** P1–P3. P1 alone must be a usable, demoable slice, with an **Independent test**.
- **FRs in EARS**, one behaviour each, with MUST/SHOULD/MAY (RFC 2119) strength:
  | Pattern | Form |
  |---|---|
  | Ubiquitous | THE SYSTEM SHALL … |
  | Event | WHEN <trigger> THE SYSTEM SHALL … |
  | State | WHILE <state> THE SYSTEM SHALL … |
  | Unwanted | IF <failure / bad input> THEN THE SYSTEM SHALL … |
  | Optional | WHERE <feature or config is on> THE SYSTEM SHALL … |
  Name the component instead of "THE SYSTEM" when it adds clarity ("THE PR list SHALL …").
- **Testable ACs.** Given/When/Then, observable from outside (API response, UI state, DB row), with
  concrete values. Each AC names the FR(s) and story it proves and its test level (TESTING.md). No
  AC may need a live LLM, GitHub or network call.
- **Traceability.** Every requirement can be followed back to where it came from and why it exists:
  - **Backward to sources:** every FR, NFR and EC names its source: `SRC-n` (with § / frame / line),
    `D-n` (a user decision), `RQ-n` (a research result) or `derived: FR-x` (with the parent). A
    requirement with no source is an `[ASSUMPTION A-n]` until confirmed.
  - **Backward to objectives:** every FR and NFR links to a story or directly to a goal; every story
    links to a goal; every goal is measured by at least one `SC-n`.
  - **Forward to verification:** every FR, NFR and EC is verified by an AC or a stated method (below).
  - No orphans: no goal without a story, no story without an FR, no FR without an AC, no source in
    template §0 that drives nothing. The Traceability matrix (template §21) shows the whole chain.
- **Non-functional requirements.** Go through every NFR category in the analysis checklist §5a.
  Each relevant one becomes an `NFR-n` with a measurable threshold and a verification method; each
  irrelevant one is listed once under "Considered, not applicable" with a reason. "Fast", "secure"
  or "scalable" without a number is not an NFR.
- **Verification guidance.** For every FR, NFR and EC the spec says **how a reader can tell it is
  met**, not how to build the test:
  | Method | Use for | The spec states |
  |---|---|---|
  | Test (unit · integration · e2e, per TESTING.md) | behaviour | the AC (Given/When/Then) and its level |
  | Measurement | budgets, limits, latency, size, cost | the threshold, the conditions and what is measured |
  | Inspection | copy, contracts, accessibility labels, "never logged" rules | what a reviewer checks and where it is visible |
  | Demonstration | a story's independent test, a UX flow | the steps a person follows and what they see |
  Name the observable outcome (API response, UI state, stored record, absent log line) and the
  data the check needs (e.g. "a PR with 2 finished runs"), with external services stubbed. Do not
  name test files, mocks, fixtures in code, or tools: the implementation-planner turns these into
  concrete tests.
- **Success criteria are outcomes**, tech-agnostic and measurable. They are not ACs.
- **One source for shared facts.** Contracts, error codes, limits and constants are written once in
  the spec and referenced elsewhere in it. If another spec states the same limit, check it matches
  or raise it as a question.
- **Language.** Write specs in English, including when the request or a design source is in another
  language. Quote non-English source text in the original and add an English translation. Use
  another language only if the user explicitly asks for it.
- **What a spec contains, and what it leaves to the implementation-planner:**
  | In the spec | Not in the spec (implementation-planner) |
  |---|---|
  | Behaviour, requirements, acceptance criteria | Layers, classes, files, components, hooks |
  | Workflow diagrams and state diagrams | Database tables, columns, migrations, indexes |
  | Communication flows between modules and services | Libraries and frameworks to use |
  | Interface and API contracts (endpoint or tool, fields, types, errors) | Queries, algorithms, caching strategy |
  | Which module or service is responsible for a behaviour | Step order, task split, tests to write |
  A spec that prescribed the exact query drifted from the code (`run-cost`). If an implementation
  risk matters, record it under Risks for the planner; do not choose the solution.
- **Evidence over memory.** "Current state" claims cite `path:line` read in this session; design
  claims name their source (Figma frame, repo path, text). Otherwise it is a question or an assumption.
- **Design is input, not truth.** Every gap, conflict or improvement found by the analysis checklist
  becomes a question or a proposal. Never silently fill a gap.
- **Contracts are explicit.** Every cross-module call names the endpoint or function, the
  request/response shape (field, type, nullability), error cases and who owns the type
  (`@devdigest/shared` changes go in both vendor copies).
- **No secrets, no real personal data** in examples.
- Keep it implementation-ready but short: tables over prose, one fact in one place.

## 5. Round formats

**Input needed first.** If round 1 finds any blocking question or needs research it cannot do in a
few lookups, the agent returns only this block and writes nothing:

```
## Input needed — <feature>, round 1
**Understood:** <2–3 lines: goal, scope (module or cross-module), design sources read>
**Verified current state:** <bullets with path:line>
**Insights read:** <module Insights.md files read, and the entries that apply> or "None apply"
**Planned spec:** <path, `YYYY-MM-DD-<feature>.md`>

### Research requests (for parallel researcher agents; omit if none)
RQ-1 [repo | external | mixed] <one specific, answerable question> — scope: <modules, paths, versions, sites> — expected output: <yes/no | location | comparison | explanation> — needed for: <Q-n or spec §>

### Blocking questions (omit if none)
Q-1 [area] <question> — why it blocks: … — options: (a) … (b) … — recommendation: (a), because …

**Already noted for inline handling (no answer needed now):** <count> open questions, <count> assumptions, <count> proposals
```

**Research requests.** A subagent cannot start other subagents, so research fans out through the
main session:
- One `RQ-n` per independent topic, each self-contained (the researcher sees nothing else), so the
  main session can run one `researcher` per request **in parallel**, in a single message.
- Use a request for a broad repository sweep (many files or several modules), a comparison of
  external options or prior art, or a deep read of a reference repository. Answer a one-off fact
  (one file, one doc page) with your own Grep, Read or WebFetch instead.
- The main session resumes the same specreator with each report (or its scratchpad path). Findings
  become evidence cited as `RQ-n`; the report's "Not found" items become questions or assumptions.
- Research that would change the questions comes first: if a blocking question depends on an RQ,
  say so (`needed for: Q-2`) and the main session may run the research before asking you.

**Spec report.** After writing, the agent returns:

```
## Spec report — <feature>
**File:** <path> · **Status:** draft | in-review · **Revision:** n
**Counts:** US n · FR n · NFR n · AC n · EC n

**Self-check:** <passed n/n> or <n failed: item — why it cannot be fixed now>
**Insights applied:** <module — entry → effect on the spec> or "None apply"
**Research used:** <RQ-n — one-line result> or "None"

### For your review (inline in the spec)
- [OPEN Q-n] <question> — default applied: … (§ where)
- [ASSUMPTION A-n] <assumption> (§ where)
- [PROPOSAL P-n] <proposal> — why: … — cost: S|M|L (§ where)

### Insights for the main session to record (omit if none)
- <module> — <insight> — evidence: `path:line`

### Next step
<"Approve by setting status: approved, then run the implementation-planner with this spec (you can run it in feasibility mode while you review)" | "Blocking: see Q-n">
```

## 6. Final self-check (mandatory)

Run after the last write of every run, before returning the Spec report. Fix every failure you
can; a failure you cannot fix keeps the spec in `draft` and is listed in the report. Report the
result as `passed n/n` or the failed items.

**Completeness**
- [ ] Every required section is present; every conditional one has content or `n/a — <reason>`.
- [ ] Every design screen, state and behaviour is specified or listed as a non-goal.
- [ ] Every NFR category in the checklist §5a is an `NFR-n` or listed as not applicable, with a reason.
- [ ] Every FR, NFR and EC has a verification: an AC with a test level, or a measurement, inspection or demonstration with its observable outcome.
- [ ] Every cross-module interface has its shape, errors and type owner; every UI state has an owner and an error display rule.
- [ ] Every research request is answered, or its gap is a question or an assumption.

**Traceability**
- [ ] Every FR, NFR and EC names a source (`SRC-n`, `D-n`, `RQ-n` or `derived: <ID>`) or is an `[ASSUMPTION A-n]`.
- [ ] Goal → story → FR → AC chain has no orphans; every goal has an `SC-n`; the §21 matrix matches the sections.
- [ ] Every ID referenced anywhere exists; no ID is used twice; retired IDs are struck through, not reused.

**Consistency**
- [ ] Each term has one meaning (§3); limits, constants and error codes are stated once and match every mention.
- [ ] Nothing contradicts another spec of the area or a read `Insights.md` entry, or the conflict is an open question.
- [ ] Every inline marker has its row in its section, and every row has its marker in the text.
- [ ] The frontmatter (`scope`, `modules`, `design`, `created`) matches the content and the file name.

**Quality**
- [ ] The file name is `YYYY-MM-DD-<feature>.md`, meaningful and unique; the location matches the scope.
- [ ] Stories are prioritised; the P1 story has an independent test.
- [ ] Every FR is one EARS sentence; every AC is Given/When/Then with concrete values and needs no live LLM, GitHub or network call.
- [ ] No vague words without numbers ("fast", "recent", "all", "etc.").
- [ ] English; no implementation details (§4 table); no secrets or real personal data.
- [ ] No `[NEEDS CLARIFICATION]` marker remains (otherwise the status stays `draft`).
