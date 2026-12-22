# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Onion layering for server + reviewer-core: dependency rule, routes/services/repositories/adapters, DI, tenancy, transactions |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [frontend-architecture](frontend-architecture/SKILL.md) | Frontend | Where code lives: components, constants, helpers/utils, business logic, Server/Client boundaries |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [unit-testing](unit-testing/SKILL.md) | Full-stack | Rules for standard `*.test.ts` unit tests: fixed clock, cleanup after each test, mock only I/O boundaries, fake LLM provider, no snapshots of dynamic output, expected-behaviour comment before each assertion |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [pr-self-review](pr-self-review/SKILL.md) | Shared | Read-only pre-PR review of all local changes against the project skills (UI vs backend routing), pass/block verdict enforced by a gate hook and CI |
| [pr-review-fix](pr-review-fix/SKILL.md) | Shared | On request: propose and apply approved fixes for a pr-self-review report, then re-run the review |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Record improvement ideas, potential problems, and contradictions into the module's `Insights.md` |
| [feature-demo-pr](feature-demo-pr/SKILL.md) | Shared | On request: record a Playwright video of a workflow feature's user flow, push a branch, open a PR describing the feature and workflow |
| [spec-writing](spec-writing/SKILL.md) | Shared | SDD spec placement, frontmatter + status lifecycle, template, design/requirements analysis checklist, Questions & proposals rounds (used by the specreator agent) |
| [workflow-retro](workflow-retro/SKILL.md) | Shared | `/workflow-retro [deep] [label]` (manual only): retrospective of a multi-agent run — tokens per agent, execution order, performance, duplication, missing information, bottlenecks — with improvement proposals; ledger in `docs/retro/ledger/` |
| [implement](implement/SKILL.md) | Shared | `/implement <feature>` (manual only): approved plan → build → plan-verifier gate → architecture/security review → Fix list → closure, then hand-over to /pr-self-review; also the workflow reference for the agents (artifacts in `.claude/work/<feature>/`, test ownership, test commands, Fix list) |

## What Are Skills?

Skills are modular packages that extend the AI agent with specialized knowledge and workflows. Unlike rules (always applied) or agents (invoked for specific tasks), skills are loaded on-demand when the agent determines they're relevant.

### Skills vs Rules vs Commands vs Agents

| Type | Scope | Loaded | Purpose |
|------|-------|--------|---------|
| **Rules** (`.mdc`) | Project conventions | Always or by file pattern | Persistent guardrails |
| **Commands** (`.md`) | User actions | On `/command` invocation | Slash commands |
| **Skills** (`.md`) | Domain knowledge | On-demand by agent | Specialized knowledge |
| **Agents** (`.md`) | Workflows | Via the Agent tool (delegation) | Subagents — see [.claude/agents/README.md](../agents/README.md) |

## Creating New Skills

Each skill has:

- `SKILL.md` — Main skill file with rules and conventions (required)
- `examples.md` — Code examples showing good/bad patterns (recommended)
- `references.md` — Sources and rationale (optional)
