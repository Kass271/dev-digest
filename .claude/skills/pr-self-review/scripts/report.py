#!/usr/bin/env python3
"""Build, check and render pr-self-review reports. The verdict is computed here, not by the model.

  finalize --draft DRAFT.json [--checks CHECKS.json] [--base REF] [--exit-code]
      Merge the reviewer's draft findings with the deterministic checks, recompute `new_code`
      from the real diff, apply baseline.json, decide the verdict, write
      .claude/pr-self-review/<branch>/<head_sha>.{json,md}. With --exit-code: exit 1 on "block".
  status [--branch B] [--sha SHA] [--base REF] [--no-fresh-check]
      Is there a fresh report for this state? The diff is hashed against the report's stored
      base when it is the merge-base with a remote branch (stacked PRs), else origin/main;
      --base overrides. Prints JSON {state, ...}; exit 0 pass, 1 block,
      2 missing, 3 stale.
  render REPORT.json
      Print the Markdown for a report.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (  # noqa: E402
    SKILL_DIR, current_branch, dump_json, git, glob_match, head_sha, load_json, report_path,
    repo_root, scope,
)

SEVERITIES = ("CRITICAL", "HIGH", "MEDIUM")
SCHEMA_VERSION = 1


def _in_ranges(line: int, ranges: list[list[int]]) -> bool:
    return any(a <= line <= b for a, b in ranges)


def _norm(f: dict, i: int) -> dict:
    sev = str(f.get("severity", "MEDIUM")).upper()
    if sev not in SEVERITIES:
        sev = "HIGH" if sev in ("ERROR", "MAJOR") else "MEDIUM"
    line = f.get("line")
    try:
        line = int(line) if line not in (None, "") else None
    except (TypeError, ValueError):
        line = None
    return {
        "id": f.get("id") or f"F-{i}",
        "source": f.get("source", "review"),
        "severity": sev,
        "domain": f.get("domain", "other"),
        "file": f.get("file", ""),
        "line": line,
        "skill": f.get("skill", ""),
        "rule": f.get("rule", ""),
        "evidence": f.get("evidence", ""),
        "fix": f.get("fix", ""),
        "verified": f.get("verified"),
        "new_code": f.get("new_code", True),
    }


def _baselined(f: dict, baseline: list[dict]) -> dict | None:
    for b in baseline:
        if not glob_match(f["file"], b["file"]):
            continue
        needles = b.get("rule_contains", [])
        needles = [needles] if isinstance(needles, str) else needles
        hay = f"{f['rule']} {f['evidence']} {f['fix']}".lower()
        if not needles or any(n.lower() in hay for n in needles):
            return b
    return None


def finalize(args) -> int:
    sc = scope(base_ref=args.base)
    root = Path(sc["root"])
    by_path = {f["path"]: f for f in sc["files"]}

    if args.checks:
        checks = load_json(Path(args.checks))
        if checks.get("head_sha") != sc["head_sha"] or checks.get("diff_hash") != sc["diff_hash"]:
            print("checks file is stale for the current state; re-run checks.py", file=sys.stderr)
            return 2
    else:
        res = subprocess.run([sys.executable, str(SKILL_DIR / "scripts" / "checks.py")]
                             + (["--base", args.base] if args.base else []),
                             capture_output=True, text=True, check=True)
        checks = json.loads(res.stdout)

    draft = load_json(Path(args.draft)) if args.draft else {"findings": []}
    routing = load_json(SKILL_DIR / "routing.json")
    baseline = load_json(SKILL_DIR / "baseline.json").get("entries", [])

    from route import route  # local import: same dir
    routed = route(sc, routing)

    blocking, advisory, pre_existing, dropped = [], [], [], []
    det = [dict(f) for f in checks.get("findings", [])]
    for f in det:
        blocking.append(f)

    for i, raw in enumerate(draft.get("findings", []), 1):
        f = _norm(raw, i)
        if f["verified"] is False:
            dropped.append(f)
            continue
        # Recompute new_code from the actual diff — never trust the draft for this.
        sf = by_path.get(f["file"])
        if sf is None:
            f["new_code"] = False
        elif f["line"] is not None and sf["status"] not in ("A", "U"):
            f["new_code"] = _in_ranges(f["line"], sf["added_ranges"])
        else:
            f["new_code"] = True
        # Baseline only covers findings NOT pinned to lines this diff adds: a known issue
        # repeated in new lines is new code and still counts.
        b = _baselined(f, baseline) if (not f["new_code"] or f["line"] is None) else None
        if not f["new_code"] or b:
            if b:
                f["baseline"] = b.get("note", "baseline")
            pre_existing.append(f)
        elif f["severity"] == "CRITICAL":
            blocking.append(f)
        else:
            advisory.append(f)

    counts = {s: sum(1 for f in blocking + advisory if f["severity"] == s) for s in SEVERITIES}
    verdict = "block" if blocking else "pass"
    skills_applied = sorted({s for d in routed["domains"].values() for s in d["skills"]})
    report = {
        "schema_version": SCHEMA_VERSION,
        "tool": "pr-self-review",
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "branch": sc["branch"],
        "base": sc["base"],
        "head_sha": sc["head_sha"],
        "diff_hash": sc["diff_hash"],
        "scope": {"file_count": routed["file_count"], "total_lines_changed": routed["total_lines_changed"],
                  "docs_only": routed["docs_only"], "large_diff": routed["large_diff"]},
        "domains": {k: {"skills": v["skills"], "files": v["files"]} for k, v in routed["domains"].items()},
        "domains_reviewed": draft.get("domains_reviewed", []),
        "skills_applied": skills_applied,
        "unrouted_skills": routed["unrouted_skills"],
        "deterministic": {"ran_commands": checks.get("ran_commands", False), "commands": checks.get("commands", [])},
        "verdict": verdict,
        "blocking_ids": [f["id"] for f in blocking],
        "counts": counts,
        "findings": blocking + advisory,
        "pre_existing": pre_existing,
        "dropped": dropped,
        "notes": draft.get("notes", ""),
    }
    out = report_path(root, sc["branch"], sc["head_sha"])
    dump_json(out, report)
    md = render(report)
    out.with_suffix(".md").write_text(md, encoding="utf-8")
    print(json.dumps({"verdict": verdict, "report": str(out), "markdown": str(out.with_suffix(".md")),
                      "blocking": report["blocking_ids"], "counts": counts}, indent=2))
    return 1 if (args.exit_code and verdict == "block") else 0


def _row(f: dict) -> str:
    loc = f"`{f['file']}{':' + str(f['line']) if f.get('line') else ''}`"
    rule = f"{f.get('skill', '')} {f.get('rule', '')}".strip()
    esc = lambda s: str(s).replace("|", "\\|").replace("\n", " ")
    return f"| {f['id']} | {f['severity']} | {loc} | {esc(rule)} | {esc(f['evidence'])} | {esc(f['fix'])} |"


def render(r: dict) -> str:
    icon = "BLOCKED" if r["verdict"] == "block" else "PASS"
    c = r["counts"]
    lines = [
        f"## Self-review: {icon}",
        "",
        f"`{r['branch']}` @ `{r['head_sha'][:10]}` · {r['scope']['file_count']} files, "
        f"{r['scope']['total_lines_changed']} changed lines · "
        f"{c['CRITICAL']} critical · {c['HIGH']} high · {c['MEDIUM']} medium · "
        f"{len(r['pre_existing'])} pre-existing",
        "",
    ]
    if r["verdict"] == "block":
        lines += [f"Blocking: {', '.join(r['blocking_ids'])}. Fix them (try `/pr-review-fix`) and re-run `/pr-self-review`.", ""]
    if r.get("override"):
        lines += [f"**Accepted risk:** {r['override']}", ""]
    if r["findings"]:
        lines += ["| ID | Severity | Where | Skill / rule | Evidence | Fix |", "|---|---|---|---|---|---|"]
        lines += [_row(f) for f in r["findings"]]
        lines.append("")
    else:
        lines += ["No findings on new code.", ""]
    if r["pre_existing"]:
        lines += ["<details><summary>Pre-existing (not blocking)</summary>", "",
                  "| ID | Severity | Where | Skill / rule | Evidence | Fix |", "|---|---|---|---|---|---|"]
        lines += [_row(f) for f in r["pre_existing"]]
        lines += ["", "</details>", ""]
    cmds = r["deterministic"]["commands"]
    if cmds:
        lines.append("Checks: " + ", ".join(f"{x['package']} `{x['command']}` → {x['status']}" for x in cmds))
    elif not r["deterministic"]["ran_commands"]:
        lines.append("Checks: static only (typecheck/tests not run).")
    lines.append("Skills applied: " + ", ".join(f"`{s}`" for s in r["skills_applied"]))
    if r["unrouted_skills"]:
        lines.append("Unrouted skills (add them to routing.json): " + ", ".join(r["unrouted_skills"]))
    return "\n".join(lines) + "\n"


def _trusted_base(root: Path, branch: str, stored: str | None) -> str | None:
    """The report's stored base, if it is the merge-base of HEAD with a remote branch other than
    this branch's own (e.g. origin/feat/parent for a stacked PR). A report finalized against a
    narrower base (`--base HEAD~1`) is not trusted: the caller then falls back to origin/main."""
    if not stored:
        return None
    own = f"origin/{branch}"
    for ref in git("for-each-ref", "--format=%(refname:short)", "refs/remotes", cwd=root).split():
        if "/" not in ref or ref == own or ref.endswith("/HEAD"):
            continue
        if git("merge-base", ref, "HEAD", cwd=root, check=False).strip() == stored:
            return stored
    return None


def status(args) -> int:
    root = repo_root()
    branch = args.branch or current_branch(root)
    sha = args.sha or head_sha(root)
    path = report_path(root, branch, sha)
    if not path.exists():
        print(json.dumps({"state": "missing", "path": str(path),
                          "reason": f"no self-review report for {branch} @ {sha[:10]}"}))
        return 2
    rep = load_json(path)
    if not args.no_fresh_check and sha == head_sha(root):
        # A stacked PR is reviewed against its parent branch, not origin/main: hash against the
        # report's base, but only when it is a real PR base (see _trusted_base); --base overrides.
        sc = scope(root, base_ref=args.base or _trusted_base(root, branch, rep.get("base")))
        if rep.get("diff_hash") != sc["diff_hash"]:
            print(json.dumps({"state": "stale", "path": str(path),
                              "reason": "files changed since the report was written"}))
            return 3
    state = rep.get("verdict", "block")
    print(json.dumps({"state": state, "path": str(path), "blocking": rep.get("blocking_ids", []),
                      "counts": rep.get("counts", {})}))
    return 0 if state == "pass" else 1


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("finalize")
    f.add_argument("--draft")
    f.add_argument("--checks")
    f.add_argument("--base")
    f.add_argument("--exit-code", action="store_true")
    s = sub.add_parser("status")
    s.add_argument("--branch")
    s.add_argument("--sha")
    s.add_argument("--base")
    s.add_argument("--no-fresh-check", action="store_true")
    r = sub.add_parser("render")
    r.add_argument("report")
    args = ap.parse_args()
    if args.cmd == "finalize":
        return finalize(args)
    if args.cmd == "status":
        return status(args)
    print(render(load_json(Path(args.report))), end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
