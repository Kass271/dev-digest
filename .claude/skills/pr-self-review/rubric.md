# pr-self-review — Severity rubric

Severity decides whether a PR may be opened or merged, so it has to be predictable. **Only CRITICAL blocks**, and only on code this diff adds or changes. When unsure between two levels, pick the lower one and say why in `evidence`. A gate that blocks on opinions gets overridden and stops protecting anything.

## CRITICAL: blocks the PR
Concrete, evidenced harm if merged. Each one needs a `file:line` you have re-read (the verify pass).

| Category | Examples in this repo |
|---|---|
| Build or tests broken | typecheck error, failing hermetic test (the deterministic checks report these) |
| Tenancy / authorization hole | a new repository query without a `workspaceId` filter; a service that acts on an id it never ownership-checked; a route that drops `getContext`'s `workspaceId` |
| Secrets | API keys, tokens, private keys, `.env` in the diff (deterministic) |
| Injection / untrusted input | an author- or model-controlled string reaching a prompt without `wrapUntrusted`; raw SQL built from input; `dangerouslySetInnerHTML` with untrusted data |
| Data loss or corruption | a multi-write use case where a partial failure leaves inconsistent rows (delete-then-insert without a transaction); a destructive migration on a populated table without a backfill |
| Crash / availability | an unhandled promise rejection path; an unbounded loop or allocation driven by input |
| Repo hard rules (CLAUDE.md) | an edited applied migration; `@devdigest/shared` changed in one copy only (deterministic) |
| Dependency rule broken in new code (onion-architecture §1, §9) | new `routes.ts` code importing `db/schema` / calling `container.db`; a vendor SDK or `fetch` added to `reviewer-core/src`; inner-ring code importing an outer ring |
| Contract break | a response or contract shape change that the other side (client/server) doesn't match in this diff |

## HIGH: must be reported, doesn't block
- Logic in the wrong ring or folder (business rule in a route/repository/component body; data fetching outside `src/lib/hooks`).
- A new route without a response schema; a new endpoint without a test.
- Server data copied into `useState`; derived state stored with an Effect.
- Extracted components or helpers without their own tests.
- UI copy hard-coded instead of `messages/en/*.json`.
- Missing accessibility on interactive elements (clickable `div`, `role="button"` without keyboard handling).
- Duplicated business rule (a second copy of an existing flow).

## MEDIUM: nice to fix
Naming, magic values, small duplication, file or folder placement that is consistent enough, overly long components that still do one thing, missing comments on non-obvious code.

## Never report
- Style the formatter or linter owns, or personal preference.
- Issues only in unchanged code: mark them pre-existing (`line` on an unchanged line), never CRITICAL.
- Known debt in `baseline.json`, unless the diff repeats the pattern in new lines (then it is new code).
- Ambiguities the project has recorded as open questions (e.g. client/Insights.md "Skill and AGENTS.md disagree on where composed data hooks live"): at most MEDIUM, citing the entry.

## Evidence standard
Every finding names the skill and rule (`onion-architecture §6`, `frontend-architecture §4`, `security`), quotes or describes the exact line, and gives a one-line fix. Set `verified: true` only after re-reading the code in the verify pass; set `verified: false` to drop a finding you could not confirm.
