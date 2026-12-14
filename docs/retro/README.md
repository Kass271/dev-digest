# Workflow retrospectives

Results of `/workflow-retro` ([skill](../../.claude/skills/workflow-retro/SKILL.md)): one entry per
reviewed multi-agent workflow run, with token use, agent execution and performance, duplication,
missing information, insights per agent and module, and improvement proposals.

- **Run it manually only**, after a workflow: `/workflow-retro` (current session context) or
  `/workflow-retro deep [label]` (adds measured token and duplication statistics from the
  session transcripts). No workflow, hook or agent starts it.
- **Ledger:** [`ledger/`](ledger/) holds one `YYYY-MM-DD-<label>.md` per retro and
  [`ledger/index.md`](ledger/index.md), one row per retro for trends.
- **Feedback loop:** proposals (`IMP-n`) are applied only after you approve them. The next retro of
  the same workflow type records whether each applied proposal had an effect, so every change to
  an agent, skill or the workflow is measured on a later run.
- Entries contain no prompt text, secrets or personal data.
