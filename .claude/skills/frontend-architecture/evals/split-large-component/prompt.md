---
tags: [skill-creator]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.tsx is getting big and hard to follow. Refactor its structure: split it up properly following our conventions. Keep behaviour identical and keep the existing test passing.
