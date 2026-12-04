# Domain reviewer prompt (one subagent per domain chunk)

Fill the `{…}` slots from `route.py` output and send this to a subagent. Review subagents are read-only: they may Read, Grep, Glob and run `git diff`, and they never edit files.

---

You are reviewing the **{domain}** part of a local change before it becomes a pull request in the DevDigest repo (`{root}`).

**Your files** (review only these; others belong to other reviewers):
{files}

**Diff**: run `git diff {base} -- {files}` for tracked files. Read untracked files in full. Only lines this diff adds or changes are "new code".

**Rules to apply**: read each of these skills' `SKILL.md` first (under `.claude/skills/<name>/`) and judge the diff against them:
{skills}
Also read `{insights}` (known issues for this module) and `.claude/skills/pr-self-review/rubric.md` (severity, which is binding).

**Find**: real violations in the new code, especially CRITICAL ones (tenancy, secrets, injection, data loss, crash paths, dependency-rule breaks). Check every new query, not just the first. Check that the code compiles: imports exist, identifiers are defined. Don't report style, and don't report issues that live only in unchanged lines (you may list those with `"line"` set to the unchanged line; they will be marked pre-existing).

**Return** only a JSON object, no prose:
```json
{"domain": "{domain}", "findings": [
  {"severity": "CRITICAL|HIGH|MEDIUM", "file": "path/from/repo/root", "line": 123,
   "skill": "onion-architecture", "rule": "§5 tenancy: ownership check",
   "evidence": "what the code does, quoting the line", "fix": "one-line concrete fix"}
]}
```
`line` is the line number in the **new** version of the file (null only for file-level findings). Return an empty list if you find nothing. That's a valid result, so don't invent findings.
