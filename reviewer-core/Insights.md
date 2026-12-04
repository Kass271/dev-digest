# reviewer-core — Insights

### 2026-12-03 - wrapUntrusted escapes only the exact lowercase closing tag
- **Category:** Problem
- **Where:** `reviewer-core/src/prompt.ts:32`
- **Evidence:** `content.replaceAll('</untrusted>', '<\\/untrusted>')`: a diff or PR title containing `</UNTRUSTED>` or `</untrusted >` closes the fence unescaped. Fixed on `feat/skills` by `neutralizeFenceTags` (linear regex `/<\s*(?:(\/)\s*)?(untrusted|skill)\b/gi`), which is not on this branch.
- **Suggestion:** merge the `feat/skills` fix (or port `neutralizeFenceTags`) and add a test with upper-case and spaced closing tags.

### 2026-12-03 - Trace log prints the pre-grounding mean score, not the returned score
- **Category:** Contradiction
- **Where:** `reviewer-core/src/review/reduce.ts:50-52`, `reviewer-core/src/review/run.ts:193,208`
- **Evidence:** `reduceReviews` sets `score` = mean of the partial (model-reported) scores, and run.ts logs `Reduced to … score=${merged.score}`. Then it returns `score: scoreFromFindings(ground.kept)`, so the run log shows a number that never appears in the UI.
- **Suggestion:** have `reduceReviews` call `scoreFromFindings(findings)` (or drop `score` from the log line) so the trace and the review agree.

### 2026-12-03 - README names exports that do not exist
- **Category:** Contradiction
- **Where:** `reviewer-core/README.md` "Public API" and "The engine also accepts…", `reviewer-core/src/index.ts:1-12`
- **Evidence:** the README lists "the `run` entrypoint", "`reduce`" and "`toReview()`"; `index.ts` exports `reviewPullRequest`, `reduceReviews` and `toReviewPayload`. The `index.ts` header still documents an agent-runner `@vercel/ncc` bundle that the README says is removed in the starter.
- **Suggestion:** fix the README names; the current file map is `reviewer-core/Docs/architecture.md`.

### 2026-12-03 - A vendor LLM client lives inside the "pure" core
- **Category:** Contradiction
- **Where:** `reviewer-core/src/llm/openrouter.ts:1,124`, `reviewer-core/src/index.ts` (last export)
- **Evidence:** `import OpenAI from 'openai'` and a raw `fetch(`${this.baseURL}/models`)`, while the README and onion-architecture §9 say the core has no network and vendor clients belong in `server/src/adapters/llm/`.
- **Suggestion:** move `OpenRouterProvider` to a server adapter (or a separate entry point the CI runner imports), keeping `src/index.ts` pure.

### 2026-12-03 - grounding and reduce have no unit tests in this package
- **Category:** Improvement
- **Where:** `reviewer-core/test/` (prompt, run, to-review only), `reviewer-core/src/grounding.ts`, `reviewer-core/src/review/reduce.ts`
- **Evidence:** `grep -l "groundFindings\|reduceReviews\|scoreFromFindings" test/*.ts` returns nothing. The gate is only covered indirectly by `run.test.ts` and by `server/test/grounding.test.ts` (the server's own copy, `server/src/platform/grounding.ts`).
- **Suggestion:** add `test/grounding.test.ts` (full-file kinds, range edges, file not in diff) and `test/reduce.test.ts` (penalties, clamp at 0, worst verdict), so the core's invariants are tested where they live.
