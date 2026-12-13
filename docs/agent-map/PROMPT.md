# Agent map page: original prompt

The prompt that produced [`devdigest-map.html`](devdigest-map.html), an interactive page with four tabs: project aim, how the Claude Code config fits together, scenarios, and a simulation.

Created 2026-12-05. To regenerate or extend the page, give this prompt to Claude Code in the repo root, together with the existing HTML.

## Prompt (verbatim)

> i need a simple diagrams in borwser which explain th aim of this project. Then other tabs provide a diagram how all skills, agents, hooks and other config md files are interract. Other tab which explain for what cases what flow exist and backward link to first diagrams. What kind of cases can be done and what skills, agents hooks or else it will trigger in this diagram if i click on any diagram elements the explantation will appear. also smal simulation if i click some button it will proof that some flows actually work in representend way. all of this should be in Ukrainian lang

## Notes

- 2026-12-12: translated to English (the original prompt below asked for Ukrainian) and updated for Lab 05: specreator, implementation-planner (was planner) with Multi-Agent / Single-Agent modes, the spec-writing skill, the agent-scoped hook readonly-bash, the mcp/ client, and a new "Write a spec (SDD)" scenario. Later the same day the spec-paths-guard hook was dropped (Specreator's write limits are prompt rules) and cross-module features got one spec in docs/specs/.
- 2026-12-13: updated for the SDD workflow audit (`docs/sdd-workflow-audit.md`): new `sdd-workflow` skill and `.claude/work/<feature>/` artifact nodes; implementation-planner feasibility mode; plan-verifier as completeness gate before the reviewers plus closure with Spec coverage; test ownership per execution mode; Fix list; pr-self-review reuse mode. The "New feature" scenario follows the new stage order. Simulation functions unchanged (`route()` does not use `not_for_review`).
- 2026-12-13 (later): `sdd-workflow` became the manual `/implement` command (specreator and implementation-planner stay manual and outside it); test-writer shown as paused; architecture-reviewer on Sonnet; lean/full review tier in the "New feature" scenario.
- The page is a single file with no dependencies besides Google Fonts. Open it in a browser.
- The simulation tab ports the real rules to JavaScript: `.claude/hooks/insights-guard.py`, `.claude/hooks/pr-self-review-gate.py`, `.claude/skills/pr-self-review/routing.json` and the `report.py` verdict rule. The 10 guard cases were checked against the real Python hook, and all 10 matched.
- If those files change, update the page's data (`AIM`, `CFG`, `CASES`) and the ported functions (`guard`, `gate`, `route`, `verdict`).
