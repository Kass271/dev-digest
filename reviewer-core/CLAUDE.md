# reviewer-core (@devdigest/reviewer-core)

## Rules (not obvious from code)
- Pure: no DB, network or filesystem. The LLM comes only through the injected `LLMProvider`.
- No JS output: the server imports `src/` via a tsconfig path alias, so `typecheck` is the build.
  Changing the public API in `src/index.ts` → also run `pnpm typecheck` in `server/`.
- The grounding gate is mandatory; the score is recomputed from surviving findings, never trusted from the model.

## Read when
- Pipeline & public API → [README.md](README.md)
- Deep-dives → [Docs/](Docs/) · feature specs → [Specs/](Specs/) · lessons → [Insights.md](Insights.md)
- Project-wide rules → [root CLAUDE.md](../CLAUDE.md)
