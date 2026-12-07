#!/usr/bin/env python3
"""PreToolUse gate: no PR is opened or merged by Claude without a passing, fresh self-review.

Intercepts Bash `gh pr create` / `gh pr merge` (any flags) and GitHub MCP tools that create or
merge a pull request. It allows the call only when
.claude/pr-self-review/<branch>/<HEAD>.json exists, still matches the current diff (diff_hash),
and has verdict "pass". Otherwise it exits 2 with the reason on stderr (fed back to Claude).

Override (a person only): start Claude Code with PR_SELF_REVIEW_ACCEPT_RISK="<reason>" in the
environment. The agent must never set it. Each use is appended to
.claude/pr-self-review/<branch>/overrides.log.

Unrelated tool calls exit 0 immediately. Freshness and verdict logic live in
.claude/skills/pr-self-review/scripts/report.py, shared with the skill and CI.
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

GH_PR = re.compile(r"(?:^|[;&|(\s])gh\b[^;&|\n]*?\bpr\s+(create|merge)\b")
MCP_PR = re.compile(r"^mcp__.*(?:create_pull_request|merge_pull_request|pull_request_create|pull_request_merge)", re.I)
PR_NUM = re.compile(r"\bpr\s+merge\s+(?:-\S+\s+)*#?(\d+)\b")
# `gh pr create … --base X` / `--base=X` / `-B X`: the PR's base, which the report must be checked against.
CREATE_BASE = re.compile(r"\bpr\s+create\b[^;&|\n]*?(?:--base[=\s]+|-B\s*)(['\"]?)([^\s'\";&|]+)\1")


def deny(msg: str) -> None:
    print(f"pr-self-review-gate: {msg}", file=sys.stderr)
    sys.exit(2)


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        sys.exit(0)
    tool = data.get("tool_name", "")
    ti = data.get("tool_input", {}) or {}
    cwd = data.get("cwd") or os.getcwd()

    action = None
    pr_number = None
    pr_base = None  # the base branch of the PR being opened/merged; None → origin/main
    if tool == "Bash":
        cmd = ti.get("command", "")
        m = GH_PR.search(cmd)
        if not m:
            sys.exit(0)
        action = m.group(1)
        n = PR_NUM.search(cmd)
        pr_number = n.group(1) if n else None
        b = CREATE_BASE.search(cmd) if action == "create" else None
        pr_base = b.group(2) if b else None
    elif MCP_PR.search(tool):
        action = "merge" if "merge" in tool.lower() else "create"
        pr_number = str(ti.get("pull_number") or ti.get("pullNumber") or "") or None
        if action == "create":
            pr_base = str(ti.get("base") or "") or None
    else:
        sys.exit(0)

    try:
        root = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=cwd,
                                   capture_output=True, text=True, check=True).stdout.strip())
    except (subprocess.CalledProcessError, OSError):
        sys.exit(0)  # not in a git repo: nothing to gate
    report_py = root / ".claude/skills/pr-self-review/scripts/report.py"
    if not report_py.exists():
        sys.exit(0)  # skill not installed in this checkout

    args = [sys.executable, str(report_py), "status"]
    target = "the current branch"
    if action == "merge" and pr_number:
        # Merging a specific PR: check the report for that PR's head commit.
        try:
            pr = json.loads(subprocess.run(
                ["gh", "pr", "view", pr_number, "--json", "headRefName,headRefOid,baseRefName"],
                cwd=root, capture_output=True, text=True, check=True, timeout=8).stdout)
            args += ["--branch", pr["headRefName"], "--sha", pr["headRefOid"]]
            pr_base = pr.get("baseRefName") or None
            target = f"PR #{pr_number} ({pr['headRefName']} @ {pr['headRefOid'][:10]})"
        except (subprocess.SubprocessError, OSError, json.JSONDecodeError, KeyError):
            pass  # fall back to the current branch

    if action == "merge" and not pr_number:
        # Merging the current branch's PR: its base comes from GitHub.
        try:
            pr_base = json.loads(subprocess.run(
                ["gh", "pr", "view", "--json", "baseRefName"],
                cwd=root, capture_output=True, text=True, check=True, timeout=8).stdout).get("baseRefName") or None
        except (subprocess.SubprocessError, OSError, json.JSONDecodeError):
            pass  # fall back to origin/main
    if pr_base:
        remote = f"origin/{pr_base}"
        known = subprocess.run(["git", "rev-parse", "--verify", "--quiet", remote], cwd=root,
                               capture_output=True, text=True).returncode == 0
        args += ["--base", remote if known else pr_base]

    res = subprocess.run(args, cwd=root, capture_output=True, text=True, timeout=60)
    try:
        st = json.loads(res.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        deny(f"could not read the self-review status ({res.stderr.strip()[:200]}). Run /pr-self-review.")
        return
    state = st.get("state")
    if state == "pass":
        sys.exit(0)

    reason = os.environ.get("PR_SELF_REVIEW_ACCEPT_RISK", "").strip()
    if reason:
        log = Path(st["path"]).parent / "overrides.log"
        log.parent.mkdir(parents=True, exist_ok=True)
        with open(log, "a", encoding="utf-8") as f:
            f.write(json.dumps({"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                                "action": action, "target": target, "state": state,
                                "blocking": st.get("blocking", []), "reason": reason}) + "\n")
        print(f"pr-self-review-gate: override accepted for {target} ({state}): {reason}", file=sys.stderr)
        sys.exit(0)

    if state == "missing":
        deny(f"no self-review for {target}. Run /pr-self-review before `gh pr {action}`.")
    if state == "stale":
        deny(f"the self-review for {target} is stale: files changed after it was written. Re-run /pr-self-review.")
    blocking = ", ".join(st.get("blocking", [])) or "see report"
    deny(f"self-review BLOCKED {target}: {st.get('counts', {}).get('CRITICAL', '?')} critical finding(s) "
         f"({blocking}). Fix them (/pr-review-fix) and re-run /pr-self-review. Report: {st['path'][:-5]}.md")


if __name__ == "__main__":
    main()
