# Agents

Project subagents for DevDigest. Claude delegates to them by their `description`, or you call one by name ("use the planner agent …") or with `@<name>`.

| Agent | Responsibility | Tools | Model | Input | Output | File |
|---|---|---|---|---|---|---|
| researcher | Repository and external research, read-only | Read, Grep, Glob, Bash, WebSearch, WebFetch, AskUserQuestion | sonnet | research question | research report | [researcher.md](researcher.md) |
| planner | Task → Development Plan (steps, files, skills, verify commands), read-only | Read, Grep, Glob | opus | task description | Development Plan | [planner.md](planner.md) |
| implementer | Executes an approved plan, runs tests and typecheck | Read, Grep, Glob, Edit, Write, Bash, Skill | sonnet | approved plan (verbatim) | Implementation report | [implementer.md](implementer.md) |
| test-writer | Writes and runs client / server / reviewer-core tests; edits test files only | Read, Grep, Glob, Edit, Write, Bash, Skill | sonnet | plan + report, plan-verifier gaps, or named targets | Test report | [test-writer.md](test-writer.md) |
| architecture-reviewer | Architecture review of a diff (onion layering, reviewer-core purity, client placement); technically read-only | Read, Grep, Glob | opus | base ref + changed files + path to a `git diff <base>` file | findings JSON (reviewer-prompt schema) | [architecture-reviewer.md](architecture-reviewer.md) |
| plan-verifier | Checks the implementation against every plan item, re-runs Verify commands | Read, Grep, Glob, Bash | sonnet | plan + implementation report (verbatim), optional base ref | verdict ledger | [plan-verifier.md](plan-verifier.md) |
| doc-writer | Documents implemented features as Markdown with Mermaid diagrams; edits `.md` only | Read, Grep, Glob, Edit, Write, Skill | sonnet | plan / report / materials + feature name | Doc report | [doc-writer.md](doc-writer.md) |

Only `tools` is enforced; every other restriction in these prompts is a prompt rule.

## Sources

- [S1] Claude Code Docs: Best practices — https://code.claude.com/docs/en/best-practices (used by: planner, implementer, plan-verifier, test-writer)
- [S2] Claude Code Docs: Subagents — https://code.claude.com/docs/en/sub-agents (used by: all agents)
- [S3] Building effective agents — https://www.anthropic.com/engineering/building-effective-agents (used by: plan-verifier)
- [S4] Claude Code Docs: Code review (local) — https://code.claude.com/docs/en/code-review-local (used by: architecture-reviewer, plan-verifier)
- [S5] Claude Code Docs: Customize code review — https://code.claude.com/docs/en/code-review-customize (used by: architecture-reviewer)
- [S6] Testing Library: Guiding principles — https://testing-library.com/docs/guiding-principles (used by: test-writer)
- [S7] Testing Library: Query priority — https://testing-library.com/docs/queries/about#priority (used by: test-writer)
- [S8] Fastify: Testing guide — https://fastify.dev/docs/latest/Guides/Testing/ (used by: test-writer)
- [S9] Vitest: Mocking — https://vitest.dev/guide/mocking (used by: test-writer; v5 docs, the repo uses Vitest 2)
- [S10] Diátaxis — https://diataxis.fr/ (used by: doc-writer)
- [S11] Write the Docs: Docs as code — https://www.writethedocs.org/guide/docs-as-code/ (used by: doc-writer)
- [S12] GitHub Docs: Creating diagrams (Mermaid) — https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams (used by: doc-writer)
- Claude Code Docs: Skills — https://code.claude.com/docs/en/skills (used by: planner, implementer)
- Equipping agents for the real world with Agent Skills — https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills (used by: planner, implementer)

## Flow

1. task → **planner** → Development Plan
2. user approves → **implementer** (plan verbatim) → Implementation report
3. optional **test-writer** (plan + report, or plan-verifier gaps) → Test report
4. in parallel: **plan-verifier** (plan + report) and **architecture-reviewer** (base ref + changed files + path to a `git diff <base>` file in the scratchpad); security review is a separate agent
5. gaps or findings → main session decides → implementer or test-writer fixes; every bug-revealing test from test-writer goes back to the implementer and must pass before step 7
6. verified → **doc-writer** (plan + report) → Doc report
7. pr-self-review gate before `gh pr create`
