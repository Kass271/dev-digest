# Agent map page: original prompt

The prompt that produced [`devdigest-map.html`](devdigest-map.html), an interactive page in Ukrainian with four tabs: project aim, how the Claude Code config fits together, scenarios, and a simulation.

Created 2026-12-05. To regenerate or extend the page, give this prompt to Claude Code in the repo root, together with the existing HTML.

## Prompt (verbatim)

> i need a simple diagrams in borwser which explain th aim of this project. Then other tabs provide a diagram how all skills, agents, hooks and other config md files are interract. Other tab which explain for what cases what flow exist and backward link to first diagrams. What kind of cases can be done and what skills, agents hooks or else it will trigger in this diagram if i click on any diagram elements the explantation will appear. also smal simulation if i click some button it will proof that some flows actually work in representend way. all of this should be in Ukrainian lang

## Notes

- The page is a single file with no dependencies besides Google Fonts. Open it in a browser.
- The simulation tab ports the real rules to JavaScript: `.claude/hooks/insights-guard.py`, `.claude/hooks/pr-self-review-gate.py`, `.claude/skills/pr-self-review/routing.json` and the `report.py` verdict rule. The 10 guard cases were checked against the real Python hook, and all 10 matched.
- If those files change, update the page's data (`AIM`, `CFG`, `CASES`) and the ported functions (`guard`, `gate`, `route`, `verdict`).
