# Prompt logging — secure structured logging for prompt construction

Status: IMPLEMENTED · Code: `reviewer-core/src/prompt.ts` (`describePrompt`, `redactSecrets`),
`server/src/platform/prompt-log.ts`, `run-logger.ts` (`record`), `app.ts` (`redact`, `genReqId`).

## Goal
One structured pino record per built prompt: what sections went in, where they came from, how big
they are, which model, correlated to the request. Never content.

## Record (`event: "prompt.assembled"`)
`correlationId`, `runId?`, `sessionId`, `feature` (`review|intent|conventions`), `provider`, `model`,
`mode?`, `chunk?`, `totalChars`, `totalTokens`, `sections: [{ name, source, chars, tokens, wrapped, items? }]`.
`reqId` is added by the Fastify request logger and equals `correlationId`.

- `name`: `system`, `injection_guard`, `skills_guard`, `intent_guard`, `task`, `pr_description`, `pr_intent`,
  `skills`, `memory`, `repo_map`, `specs`, `callers`, `diff`; intent: `pr_title`, `issue#N`, `doc:<path>`,
  `branch`, `commits`, `files`; conventions: `file_list`, `file:<path>`.
- `source`: `agent_config`, `builtin`, `pull_request`, `pr_intent`, `skills`, `repo_intel`, `project_context`,
  `git_diff`, `github_issue`, `repo_doc`, `repo_file`.
- `items`: counts / skill names + versions only.
- Tokens: the injected tokenizer for reviews, intent and conventions (chars/4 fallback). Sizing is the single core helper `sizeSection`.

## Verbose mode (local development only)
`PROMPT_LOG_VERBOSE=true` AND `NODE_ENV=development` set explicitly in the raw env (`config.promptLogVerbose`);
unset NODE_ENV or any other value ignores it with one startup warning. The record moves to `debug` and sections gain `sha256` (12 hex), `fileStats` (diff) and `sample`
(<=200 chars after `redactSecrets`; only `system`, `task`, `pr_title`; never `pr_intent`, which paraphrases linked docs/issues). The key is `sample`, not `preview`,
because the pino redact list removes `preview`/`text`/`content`/... anywhere in a record.

## Never logged (verbose or not)
Diff text, skill bodies, specs, linked doc content, issue bodies, memory, repo map, callers, file contents,
secrets. The record is pino only: not SSE, not the Live Log, not the run trace.

## Known gap
`run_traces.prompt_assembly` still stores full section text (incl. the diff) for the Trace drawer. That is
storage, not logging, and needs its own decision.
