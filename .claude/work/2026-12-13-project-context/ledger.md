## Verification ledger (≤ 8 KB)
Command keys:
- SU = `cd server && pnpm typecheck && pnpm exec vitest run <file> --silent`
- SI = the same with an `.it.test.ts` file (Docker)
- RC = `cd reviewer-core && npm run typecheck && npx --no-install vitest run test/project-context.test.ts --silent`
- CU = `cd client && pnpm typecheck && pnpm exec vitest run <path> --silent`

ACs:
- AC-1 · listing of tracked md, order, chars, source, sha · S2,S8,S9 · SI test/project-context.it.test.ts
- AC-2 · 5,000 cap + truncated + notice · S6,S13,S16 · SU test/project-context-helpers.test.ts; CU src/components/project-context
- AC-3 · 409 not cloned + UI states · S8,S9,S13,S16 · SI project-context.it; CU components/project-context
- AC-4 · content endpoint · S8,S9 · SI project-context.it
- AC-5 · path rejection, no read outside clone · S2,S6,S8,S9 · SU git-list-files, project-context-service; SI project-context.it
- AC-6 · sidebar link + crumb · S16 · CU src/app/repos/[repoId]/context
- AC-7 · agent tab checked, Save sends IF-4 · S13 · CU components/project-context
- AC-8 · skill tab note + used by · S15 · CU SkillEditor
- AC-9 · filter (tab + page) · S13,S16 · CU components/project-context; context page
- AC-10 · per-doc estimate + totals, no "Chunks" · S11,S13,S15 · CU components/project-context
- AC-11 · agent effective footer + notes · S13,S14 · CU AgentEditor
- AC-12 · over-limit warning disables Save · S13 · CU components/project-context
- AC-13 · skill save, other agent over budget · S8,S9 · SU project-context-service; SI project-context.it
- AC-14 · 422 codes, nothing stored · S8,S9 · SU project-context-service; SI project-context.it
- AC-15 · replace set, no version bump, IF-3 sizes · S7,S8,S9 · SI project-context.it
- AC-16 · inert Markdown, no edit · S13,S16 · CU components/project-context; context page
- AC-17 · missing badge + detach · S13 · CU components/project-context
- AC-19 · effective context in prompt + trace · S4,S5,S10 · SI test/project-context-run.it.test.ts
- AC-20 · missing / not_cloned skip, run done · S8,S10 · SI project-context-run.it
- AC-21 · heading + fence safety · S4 · RC
- AC-22 · whole-doc budget · S4 · RC
- AC-23 · byte-identical + bare string · S4 · RC
- AC-24 · map-reduce repeats block · S5 · RC
- AC-25 · trace section rows + skipped · S12 · CU RunTraceDrawer/_components/ProjectContextSection
- AC-26 · old trace unchanged · S12 · CU TraceBody
- AC-27 · log line, no text in pino or SSE · S10 · SI project-context-run.it
- AC-28 · cross-workspace 404, counts · S7,S8,S9 · SI project-context.it
- AC-29 · cascades on delete · S3,S9 · SI project-context.it
- AC-30 · keyboard + labels · S13,S16 · CU components/project-context; context page
- AC-31 · empty states · S13,S16 · CU both
- AC-32 · used_by_agents=3 · S6,S8,S9,S16 · SU helpers; SI project-context.it; CU context page
- AC-33 · page panes + footer · S16 · CU context page
- AC-34 · Re-index wait 60 s · S16 · CU context page
- AC-35 · tabs, ?tab, draft, repo switch · S14,S15 · CU AgentEditor; SkillEditor
- AC-36 · source labels · S6 · SU project-context-helpers
- AC-37 · preview drawer Attach · S13 · CU components/project-context
- AC-38 · skill own set over limit · S8,S9 · SU project-context-service; SI project-context.it

V-checks:
- V-1..V-3, V-7, V-8 · manual by the user (Q-4) · — · see Whole-change verification
- V-4, V-5 · inspection · new client files · reviewer and user
- V-6 · shared copies + mcp/e2e unchanged · S1,S2 · `git diff --no-index` + `git status --short mcp/ e2e/`

Steps:
- S1 contracts both copies · SU typecheck both packages + diff · S2 listFiles · SU git-list-files · S3 schema+migration · db:generate
- S4–S5 core · RC · S6 helpers · SU helpers · S7 repo · typecheck · S8 service · SU service · S9 routes · SI project-context.it · S10 executor · SI project-context-run.it
- S11–S16 client · CU per step · S17 docs

Constraints:
- C1 shared both copies identical (added hunks) · C2 new migration only · C3 Zod on routes · C4 workspaceId everywhere · C5 module via container getter · C6 core pure
- C7 client hooks/i18n/kit · C8 no value import from shared · C9 no doc text in logs · C10 JS path sort · C11 symlinks excluded, `..` segment · C12 linear regex

Out of scope:
- OUT1 P-1, P-2, P-4, P-5 · OUT2 resync/index-state scoping · OUT3 mcp/e2e/CI runner · OUT4 baseline debt

Tasks:
- T1 S1–S3 · T2 S4–S5 · T3 S6–S8 · T4 S11–S12 · T5 S9 · T6 S13–S14 · T7 S10 · T8 S15–S16 · T9 S17

Whole change:
- WC · whole-change verification · — · reviewer-core full + typecheck; server unit + .it.test + typecheck; client full + typecheck; shared diff; mcp/e2e untouched

Spec coverage map:
- FR-001 → AC-1 · FR-002 → AC-2 · FR-003 → AC-3 · FR-004 → AC-4 · FR-005 → AC-5 · FR-006 → AC-6 · FR-008 → AC-7 · FR-009 → AC-8 · FR-010 → AC-9
- FR-011 → AC-10 · FR-012 → AC-11 · FR-013 → AC-12 · FR-014 → AC-16 · FR-015 → AC-17 · FR-016 → AC-15 · FR-017 → AC-13, AC-14, AC-38 · FR-018 → AC-14 · FR-019 → AC-15
- FR-021 → AC-19 · FR-022 → AC-19 · FR-023 → AC-20 · FR-024 → AC-21 · FR-025 → AC-22 · FR-026 → AC-23 · FR-027 → AC-24 · FR-028 → AC-19, AC-20
- FR-029 → AC-25 · FR-030 → AC-25 · FR-031 → AC-26 · FR-032 → AC-20, AC-27 · FR-033 → AC-10, AC-33 · FR-034 → AC-33 · FR-035 → AC-32, AC-33 · FR-036 → AC-34
- FR-037 → AC-35 · FR-038 → AC-35 · FR-039 → AC-36 · FR-040 → AC-37 · FR-041 → AC-32
- NFR-001 → AC-28 · NFR-002 → AC-21 · NFR-003 → AC-5 · NFR-004 → AC-27 · NFR-005 → AC-22, V-3 · NFR-006 → V-1 · NFR-007 → V-2, AC-20
- NFR-008 → AC-23, AC-26, V-6 · NFR-009 → AC-30, V-4 · NFR-010 → V-5 · NFR-011 → AC-19, AC-20 · NFR-012 → AC-29 · NFR-013 → V-6 · NFR-014 → AC-2, AC-22
- EC-1 → AC-3, AC-20 · EC-2 → AC-17, AC-20 · EC-3 → AC-22, AC-12 · EC-4 → AC-12, AC-22 · EC-5 → AC-11, AC-19, AC-32 · EC-6 → AC-19 · EC-7 → AC-21 · EC-8 → AC-21
- EC-9 → AC-31 · EC-10 → AC-22 · EC-11 → AC-15 · EC-12 → AC-1, AC-5, AC-14 · EC-13 → AC-35 · EC-14 → AC-34 · EC-15 → AC-38
- SC-001 → V-7 · SC-002 → V-3 · SC-003 → V-8
- Retired: FR-007, FR-020, IF-8, AC-18

