#!/usr/bin/env python3
"""Deterministic checks for pr-self-review: no LLM, objective, run before the review.

Usage: python3 checks.py [--base REF] [--run] [--out FILE]
  (default)  static checks: applied-migration edits, one-sided @devdigest/shared change, secrets
  --run      also run typecheck + hermetic tests for each touched package

Prints / writes JSON {head_sha, diff_hash, findings:[...], commands:[...]}.
Every failed check is a CRITICAL finding on new code; a command that could not run
(missing deps) is reported under `commands` with status "skipped", never as a pass.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import dump_json, scope  # noqa: E402

SHARED = ("server/src/vendor/shared/", "client/src/vendor/shared/")
MIGRATIONS = "server/src/db/migrations/"

SECRET_PATTERNS = [
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("Anthropic API key", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}")),
    ("OpenAI-style API key", re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9]{32,}")),
    ("GitHub token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b")),
    ("GitHub fine-grained token", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{60,}")),
    ("Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("Private key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----")),
]

# Touched package → commands (cwd = package dir). server/client use pnpm; reviewer-core/e2e npm.
PACKAGES = {
    "server": {
        "manager": "pnpm",
        "commands": [["pnpm", "typecheck"], ["pnpm", "vitest", "run", "--exclude", "**/*.it.test.ts"]],
        "needs": ["server/node_modules", "reviewer-core/node_modules"],
    },
    "client": {
        "manager": "pnpm",
        "commands": [["pnpm", "typecheck"], ["pnpm", "test"]],
        "needs": ["client/node_modules"],
    },
    "reviewer-core": {
        "manager": "npm",
        "commands": [["npm", "run", "typecheck"], ["npm", "test"]],
        "needs": ["reviewer-core/node_modules"],
    },
    "e2e": {
        "manager": "npm",
        "commands": [["npm", "run", "typecheck"]],
        "needs": ["e2e/node_modules"],
    },
}
# reviewer-core is compiled as part of the server typecheck too.
ALSO_TRIGGERS = {"reviewer-core": ["server"], "server/src/vendor/shared": ["server", "reviewer-core"],
                 "client/src/vendor/shared": ["client"]}


def finding(fid: str, file: str, line: int | None, rule: str, evidence: str, fix: str) -> dict:
    return {
        "id": fid,
        "source": "deterministic",
        "severity": "CRITICAL",
        "domain": "checks",
        "file": file,
        "line": line,
        "skill": "pr-self-review",
        "rule": rule,
        "evidence": evidence,
        "fix": fix,
        "new_code": True,
        "verified": True,
    }


def check_migrations(sc: dict, root: Path) -> list[dict]:
    out = []
    for f in sc["files"]:
        p = f["path"]
        if not p.startswith(MIGRATIONS) or p.endswith("_journal.json"):
            continue
        existed = subprocess.run(["git", "cat-file", "-e", f"{sc['base']}:{p}"], cwd=root,
                                 capture_output=True).returncode == 0
        if existed and f["status"] in ("M", "D", "R"):
            out.append(finding(
                f"DET-MIG-{len(out)+1}", p, None, "CLAUDE.md: do not touch applied migrations",
                f"{p} exists on the base branch and is {'modified' if f['status']=='M' else 'deleted/renamed'} "
                "(an edited applied migration is silently skipped on existing databases).",
                "Revert this file and add a NEW migration (`cd server && pnpm db:generate`).",
            ))
    return out


def check_shared(sc: dict, root: Path) -> list[dict]:
    out = []
    changed = {f["path"] for f in sc["files"]}
    seen = set()
    for f in sc["files"]:
        p = f["path"]
        for i, prefix in enumerate(SHARED):
            if not p.startswith(prefix):
                continue
            rel = p[len(prefix):]
            if rel in seen:
                continue
            seen.add(rel)
            other = SHARED[1 - i] + rel
            if other in changed:
                continue
            a, b = root / p, root / other
            same = a.exists() and b.exists() and a.read_bytes() == b.read_bytes()
            if not same:
                out.append(finding(
                    f"DET-SHARED-{len(out)+1}", p, None,
                    "CLAUDE.md: @devdigest/shared exists twice — change both",
                    f"{p} changed but {other} did not, and the two copies now differ.",
                    f"Apply the same change to {other} (or confirm the copies were meant to differ and record it in Insights.md).",
                ))
    return out


def check_secrets(sc: dict, root: Path) -> list[dict]:
    out = []
    for f in sc["files"]:
        p = f["path"]
        name = Path(p).name
        if (name == ".env" or name.startswith(".env.")) and not name.endswith((".example", ".sample", ".template")):
            out.append(finding(f"DET-SECRET-{len(out)+1}", p, None, "security: no secrets in the repo",
                               f"Environment file {p} is part of the change.", "Remove it from the change and keep it gitignored."))
            continue
        fp = root / p
        if not fp.is_file() or not f["added_ranges"]:
            continue
        try:
            lines = fp.read_text(encoding="utf-8").splitlines()
        except (UnicodeDecodeError, OSError):
            continue
        for a, b in f["added_ranges"]:
            for n in range(a, min(b, len(lines)) + 1):
                text = lines[n - 1]
                for label, rx in SECRET_PATTERNS:
                    if rx.search(text):
                        out.append(finding(
                            f"DET-SECRET-{len(out)+1}", p, n, "security: no secrets in the repo",
                            f"Line {n} matches a {label} pattern.",
                            "Remove the value, rotate the credential, and load it from the secrets provider / env at runtime.",
                        ))
                        break
    return out


def touched_packages(sc: dict) -> list[str]:
    pkgs: set[str] = set()
    for f in sc["files"]:
        p = f["path"]
        top = p.split("/", 1)[0]
        if top in PACKAGES:
            pkgs.add(top)
        for prefix, extra in ALSO_TRIGGERS.items():
            if p.startswith(prefix):
                pkgs.update(extra)
    return sorted(pkgs)


def run_commands(sc: dict, root: Path) -> tuple[list[dict], list[dict]]:
    findings, cmds = [], []
    for pkg in touched_packages(sc):
        spec = PACKAGES[pkg]
        missing = [n for n in spec["needs"] if not (root / n).exists()]
        for cmd in spec["commands"]:
            entry = {"package": pkg, "command": " ".join(cmd)}
            if missing:
                entry.update(status="skipped", reason=f"missing {', '.join(missing)} (install deps first)")
                cmds.append(entry)
                continue
            try:
                res = subprocess.run(cmd, cwd=root / pkg, capture_output=True, text=True, timeout=900)
            except (OSError, subprocess.TimeoutExpired) as e:
                entry.update(status="error", reason=str(e))
                cmds.append(entry)
                findings.append(finding(f"DET-CMD-{len(findings)+1}", pkg, None,
                                        "typecheck and tests must pass", f"`{entry['command']}` could not complete: {e}",
                                        "Run it locally and fix the failure."))
                continue
            tail = (res.stdout + res.stderr).strip().splitlines()[-25:]
            entry.update(status="pass" if res.returncode == 0 else "fail", exit_code=res.returncode, tail=tail)
            cmds.append(entry)
            if res.returncode != 0:
                findings.append(finding(
                    f"DET-CMD-{len(findings)+1}", pkg, None, "typecheck and tests must pass",
                    f"`{entry['command']}` in {pkg}/ exited {res.returncode}. Last lines: " + " | ".join(tail[-6:]),
                    f"Fix the failure; re-run `{entry['command']}` in {pkg}/.",
                ))
    return findings, cmds


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None)
    ap.add_argument("--run", action="store_true", help="also run typecheck + hermetic tests per touched package")
    ap.add_argument("--out", default=None, help="write JSON here as well as stdout")
    args = ap.parse_args()

    sc = scope(base_ref=args.base)
    root = Path(sc["root"])
    findings = check_migrations(sc, root) + check_shared(sc, root) + check_secrets(sc, root)
    cmds: list[dict] = []
    if args.run:
        f2, cmds = run_commands(sc, root)
        findings += f2
    result = {
        "head_sha": sc["head_sha"],
        "diff_hash": sc["diff_hash"],
        "ran_commands": args.run,
        "packages": touched_packages(sc),
        "findings": findings,
        "commands": cmds,
    }
    if args.out:
        dump_json(Path(args.out), result)
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
