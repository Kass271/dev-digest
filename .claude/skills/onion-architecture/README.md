# onion-architecture

This skill covers **Onion Architecture for the DevDigest backend** (`server/` and `reviewer-core/`). It answers which ring a piece of backend code belongs to, which way dependencies may point, and what each layer may and may not do, for our stack: Fastify 5, Drizzle and Postgres, Zod, the hand-written DI container, the adapters, and reviewer-core. API details for each library live in `fastify-best-practices`, `drizzle-orm-patterns`, `postgresql-table-design` and `zod`.

## Files

| File | Contents |
|---|---|
| [SKILL.md](SKILL.md) | §1–§13: the dependency rule, the ring map onto real files, the rules for each ring, the review checklist, and the DevDigest map |
| [examples.md](examples.md) | Good and bad code modelled on real modules (pulls, repos, agents, jobs, reviewer-core) |
| [references.md](references.md) | 27 verified sources: Palermo, Martin, Cockburn, Fowler, Graça, Stemmler, and the Fastify, Drizzle and dependency-cruiser docs. Each says what we took from it and which § it supports. |
| `evals/` | Test cases in skill-creator / `claude plugin eval` format |

## Updating

1. Keep § numbers stable. Every rule needs a `Backs: §N` source in `references.md`.
2. If the server layout changes (new module shape, a DI change), update §2 and §13 together with `server/AGENTS.md`.
3. Record violations you find with `engineering-insights`. Don't silently refactor them.
