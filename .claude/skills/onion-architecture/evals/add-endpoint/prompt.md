---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add a new endpoint GET /repos/:id/pulls/stats to the server that returns, for one repo, the number of PRs per review status (needs_review / reviewed / stale) and the average latest review score. Implement it with a test, and make sure server typecheck and unit tests pass.
