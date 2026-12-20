# Cross-module specifications

This directory contains **only specifications for features that affect more than one module**
(for example `server` + `client`, or `server` + `mcp`). One feature, one file,
named `YYYY-MM-DD-<feature>.md` (creation date + a meaningful feature name, e.g.
`2026-12-12-pr-run-history.md`), covering every module it touches, with a "Module breakdown"
section. Specs are written in English.

Specifications that affect a single module do **not** belong here. They stay in that module's
`Specs/` directory: `server/Specs/`, `client/Specs/`, `reviewer-core/Specs/`, `e2e/Specs/`, `mcp/Specs/`.

- Written by the [specreator](../../.claude/agents/specreator.md) agent, in the format of the
  [spec-writing skill](../../.claude/skills/spec-writing/SKILL.md).
- Lifecycle: `draft → in-review → approved → implemented` (or `superseded`). Only a person sets
  `approved`, by editing the frontmatter `status:` after review. The implementation-planner plans
  only from approved specs.
- This README is owned by people, not by specreator.
