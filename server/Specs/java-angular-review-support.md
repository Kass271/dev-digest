# Plan: Java + Angular review support in DevDigest

## Context
The user asked whether DevDigest can review Java or Angular code. Findings:
- **The review engine already handles any language.** reviewer-core takes the raw PR diff, the LLM reads it, and the grounding gate (`reviewer-core/src/grounding.ts`) checks citations against diff lines only. A Java or Angular PR is reviewed today.
- **Gap 1: the reviewer prompts assume Node.** All 5 seeded agents (`server/src/db/seed-prompts.ts`, mirrored in `docs/agent-prompts/*.md`) say "Node.js (TypeScript, ESM) service … Fastify 5" and have Node-only sections ("Event loop & memory (Node)"). On a Java or Angular PR they look for the wrong defects.
- **Gap 2: repo-intel only indexes TS/JS.** `SUPPORTED_EXT = ['.ts','.tsx','.js','.jsx','.mjs','.cjs']` (`server/src/modules/repo-intel/constants.ts:14`). `langForFile` (`server/src/adapters/astgrep/index.ts:57`) returns null for anything else, and the import graph uses dependency-cruiser (JS/TS only, `server/src/adapters/depgraph/index.ts`). Angular `.ts` files are already indexed. Java gets no symbols, callers, file rank or repo map; the facade degrades to empty results without throwing.

Goal (user chose "Full Java + Angular"): Java and Angular reviewers seeded, Node-specific wording kept out of the general ones, and Java indexed by repo-intel with the same facts TS gets.

## Approach

### Part A — Reviewer prompts (no schema change)
1. In `server/src/db/seed-prompts.ts`, add `JAVA_REVIEWER_PROMPT` and `ANGULAR_REVIEWER_PROMPT`. Reuse the existing prompt skeleton (Role → focus areas → severity rubric → output rules) from `GENERAL_REVIEWER_PROMPT`, and keep the shared severity block word for word.
   - Java: null safety/Optional, equals/hashCode, resource leaks (try-with-resources), concurrency (synchronized, executors), exceptions, Spring (transactions, bean scope, @Transactional self-invocation), JPA N+1/lazy loading, SQL injection, deserialization.
   - Angular: unsubscribed RxJS subscriptions, change detection/OnPush, `trackBy`, `bypassSecurityTrust*`/XSS, DI scope, signals vs observables, template-driven logic, lazy-loaded routes.
2. Add both agents to `seedAgents` in `server/src/db/seed.ts:183`. Seeding is idempotent by name (`seed.ts:240-246`), so existing workspaces receive them on the next seed. Seed them `enabled: false` so a TS repo doesn't run them by default (the user can toggle them in Agents).
3. Mirror the prompts as `docs/agent-prompts/java-reviewer.md` and `angular-reviewer.md` and add them to `docs/agent-prompts/README.md`.
4. Leave the 5 existing prompts alone. They are this repo's own reviewers and the Java/Angular agents cover other stacks.

### Part B — Java in repo-intel
Read `server/src/modules/repo-intel/README.md` and `server/Insights.md` first.
1. **Grammar.** Add `@ast-grep/lang-java` (pnpm, in `server/`) and register it once with `registerDynamicLanguage` (exported by `@ast-grep/napi` 0.43, already a dependency) inside `adapters/astgrep/index.ts`. Before coding, verify that the package version is compatible with napi 0.43. If it isn't, fall back to regex extraction for Java in `adapters/codeindex/extract.ts`, the existing degraded path.
2. **Extensions.** Change `SUPPORTED_EXT` to include `.java`, and map `.java` → Java in `langForFile`. Add `target` and `.gradle` to `EXCLUDED_DIRS` (`build` and `out` are already there). Bump `INDEXER_VERSION` to 3 so existing indexes rebuild.
3. **Symbols/references.** `parseSymbols`/`parseReferences` currently switch on TS node kinds (`function_declaration`, `class_declaration`, …, `index.ts:226-320`). Add a Java branch (`class_declaration`, `interface_declaration`, `enum_declaration`, `record_declaration`, `method_declaration`, `constructor_declaration`, `field_declaration`; references = `method_invocation`, `object_creation_expression`, `type_identifier`). Keep the dual-emit `Class.method` + `method` convention. A symbol is "exported" when it has a `public` modifier. Put the Java code in `adapters/astgrep/java.ts` so `index.ts` only dispatches by language.
4. **Import graph.** dependency-cruiser can't read Java. Add `JavaImportGraph` in `adapters/depgraph/java.ts`:
   - Parse `package` and `import` declarations with ast-grep.
   - Resolve `a.b.C` → the indexed file whose package + class name match (map built from the walked `.java` files, so it works for any source-root layout: `src/main/java`, multi-module).
   - Skip wildcards and JDK/external imports that don't resolve.
   - Make `DepCruiseGraph.buildEdges` a composite: pass JS/TS files to cruise and `.java` files to `JavaImportGraph`, then concatenate the edges. The `DepGraph` port and `container.depgraph` stay the same.
   - Note: `adapters/depgraph/index.ts` has NUL bytes in its first 8 KB, so Edit/Write refuse it. Put the composite in a new file (`adapters/depgraph/composite.ts`) and switch the import in `platform/container.ts:34`, so the binary-looking file never needs editing. Record this in `server/Insights.md` via engineering-insights.
5. **Endpoints/crons** (`adapters/codeindex/extract.ts`): optional. Add Spring `@GetMapping/@PostMapping/@RequestMapping` and `@Scheduled` regexes only if they are cheap. Not required for review context.
6. `rank.ts`, `repo-map.ts` and the `run-executor.ts` wiring (`getRepoMap`/`getFileRank`/`getCallerSignatures`) need no change, because they are language-agnostic once symbols and edges exist.

### Part C — Angular extras (light)
- `.ts` components/services are already indexed. Angular templates (`.html`) are left out of parsing. They still appear in the diff and are reviewed by the Angular agent, which is enough for this scope.

## Files to modify / add
- `server/src/db/seed-prompts.ts`, `server/src/db/seed.ts`, `docs/agent-prompts/{java,angular}-reviewer.md`, `docs/agent-prompts/README.md`
- `server/src/modules/repo-intel/constants.ts`
- `server/src/adapters/astgrep/index.ts` + new `server/src/adapters/astgrep/java.ts`
- new `server/src/adapters/depgraph/java.ts`, new `server/src/adapters/depgraph/composite.ts`, `server/src/platform/container.ts` (one import)
- `server/package.json` / `pnpm-lock.yaml` (`@ast-grep/lang-java`)
- `server/src/modules/repo-intel/README.md` (supported languages), `server/Insights.md` (append-only)

Skills: onion-architecture, typescript-expert (server); security (prompt content). No migration is needed: no DB schema change.

## Verification
1. Unit (hermetic, `cd server && pnpm test`):
   - `test/astgrep-java.test.ts`: a fixture class with a method, constructor and record. Expect qualified + bare symbols, signatures, `exported` from `public`, and references to `new Foo()` and `foo.bar()`.
   - `test/depgraph-java.test.ts`: a temp dir with `com/acme/A.java` importing `com.acme.b.B`. Expect edge A→B; a JDK import produces no edge; a wildcard import is skipped.
   - The existing TS indexer tests still pass (no TS regression).
2. `pnpm typecheck` in `server/`.
3. Integration (`*.it.test.ts`, Docker): full-index a small Java fixture repo. Expect `repo_index_state` status `full`, rows in symbols/file_edges, and a non-empty `getRepoMap`.
4. End to end with `./scripts/dev.sh`:
   - Add a public Spring Boot repo, wait for the Indexed badge, import a PR, and enable the Java Reviewer. The review prompt contains a repo map, and the findings are Java-specific and grounded.
   - Repeat with an Angular repo and the Angular Reviewer.
5. Before the PR: `/pr-self-review` (domains backend + db seed).
