# e2e (@devdigest/e2e)

## Rules (not obvious from code)
- A flow = `specs/NN-name.flow.json` (agent-browser commands); `wait --text` / `wait --url` ARE the assertions.
- Deterministic locators only; never the AI `chat` command; no LLM calls.
- Flows assume a freshly seeded DB with only the demo repo → run `npm run e2e:hermetic`, not against the dev DB.

## Read when
- Running & flow format → [README.md](README.md)
- Deep-dives → [Docs/](Docs/) · flows → [specs/](specs/) · lessons → [Insights.md](Insights.md)
- Project-wide rules → [root AGENTS.md](../AGENTS.md)
