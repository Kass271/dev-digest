"""Shared helpers for pr-self-review: glob matching, git scope, diff hash, report paths.

The skill, the PreToolUse gate hook and CI all import this module, so they agree on
what "the change under review" is and whether a report is still fresh. Stdlib only.
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True  # importing must not create untracked files (would change diff_hash)

import hashlib
import json
import os
import re
import subprocess
from functools import lru_cache
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
REPORTS_DIRNAME = ".claude/pr-self-review"

# Never reviewed, never hashed: generated, vendored-deps, binary-ish, and our own reports.
EXCLUDE_GLOBS = [
    "**/node_modules/**",
    "**/dist/**",
    "**/.next/**",
    "**/out/**",
    "**/coverage/**",
    "**/pnpm-lock.yaml",
    "**/package-lock.json",
    "**/*.tsbuildinfo",
    "**/__pycache__/**",
    "**/*.pyc",
    "**/*.{png,jpg,jpeg,gif,webp,ico,mp4,webm,woff,woff2,ttf,pdf,zip}",
    ".claude/pr-self-review/**",
    ".claude/worktrees/**",
]


# ---------------------------------------------------------------- globs

@lru_cache(maxsize=512)
def _glob_re(pattern: str) -> re.Pattern[str]:
    """Translate a path glob (`**`, `*`, `?`, `{a,b}`) into an anchored regex."""
    i, out = 0, []
    while i < len(pattern):
        c = pattern[i]
        if pattern.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif pattern.startswith("**", i):
            out.append(".*")
            i += 2
        elif c == "*":
            out.append("[^/]*")
            i += 1
        elif c == "?":
            out.append("[^/]")
            i += 1
        elif c == "{":
            j = pattern.index("}", i)
            alts = pattern[i + 1 : j].split(",")
            out.append("(?:" + "|".join(re.escape(a) for a in alts) + ")")
            i = j + 1
        else:
            out.append(re.escape(c))
            i += 1
    return re.compile("^" + "".join(out) + "$")


def glob_match(path: str, pattern: str) -> bool:
    return bool(_glob_re(pattern).match(path))


def any_match(path: str, patterns: list[str]) -> bool:
    return any(glob_match(path, p) for p in patterns)


def excluded(path: str) -> bool:
    return any_match(path, EXCLUDE_GLOBS)


# ---------------------------------------------------------------- git

def git(*args: str, cwd: str | Path, check: bool = True) -> str:
    res = subprocess.run(
        ["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False
    )
    if check and res.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {res.stderr.strip()}")
    return res.stdout


def repo_root(cwd: str | Path | None = None) -> Path:
    return Path(git("rev-parse", "--show-toplevel", cwd=cwd or os.getcwd()).strip())


def current_branch(root: Path) -> str:
    name = git("rev-parse", "--abbrev-ref", "HEAD", cwd=root).strip()
    return name if name != "HEAD" else "detached"


def head_sha(root: Path) -> str:
    return git("rev-parse", "HEAD", cwd=root).strip()


def resolve_base(root: Path, base_ref: str | None = None) -> str:
    """merge-base of HEAD with the base branch (origin/main preferred)."""
    candidates = [base_ref] if base_ref else []
    candidates += ["origin/main", "main"]
    for ref in candidates:
        if not ref:
            continue
        out = git("merge-base", ref, "HEAD", cwd=root, check=False).strip()
        if out:
            return out
    raise RuntimeError("could not find a merge-base with origin/main or main")


_HUNK = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@")


def _split_diff(diff: str) -> dict[str, str]:
    """Split a unified diff into {new_path: block}."""
    blocks: dict[str, str] = {}
    cur_path, cur = None, []
    for line in diff.splitlines(keepends=True):
        if line.startswith("diff --git "):
            if cur_path is not None:
                blocks[cur_path] = "".join(cur)
            m = re.match(r'^diff --git "?a/(.+?)"? "?b/(.+?)"?\n?$', line)
            cur_path = m.group(2) if m else line.split()[-1][2:]
            cur = [line]
        elif cur_path is not None:
            cur.append(line)
    if cur_path is not None:
        blocks[cur_path] = "".join(cur)
    return blocks


def _added_ranges(block: str) -> list[list[int]]:
    ranges = []
    for line in block.splitlines():
        m = _HUNK.match(line)
        if m:
            start, count = int(m.group(1)), int(m.group(2) or "1")
            if count > 0:
                ranges.append([start, start + count - 1])
    return ranges


def scope(root: Path | None = None, base_ref: str | None = None) -> dict:
    """The change under review: base..working tree, plus untracked files.

    Returns {root, base, head_sha, branch, files:[{path,status,added_ranges,lines_changed}],
    diff_hash, total_lines_changed}. `diff_hash` covers exactly the reviewed content, so any
    edit, staged or not, or any new commit makes an older report stale.
    """
    root = root or repo_root()
    base = resolve_base(root, base_ref)
    status_out = git("diff", "--name-status", "-M", base, cwd=root)
    statuses: dict[str, str] = {}
    for line in status_out.splitlines():
        parts = line.split("\t")
        if not parts or not parts[0]:
            continue
        code = parts[0][0]
        path = parts[-1]
        statuses[path] = code

    full = git("diff", "--no-color", "--no-ext-diff", "-U0", "-M", base, cwd=root)
    blocks = _split_diff(full)

    untracked = [
        p for p in git("ls-files", "--others", "--exclude-standard", cwd=root).splitlines() if p
    ]

    h = hashlib.sha256()
    files = []
    total = 0
    for path in sorted(set(statuses) | set(blocks)):
        if excluded(path):
            continue
        block = blocks.get(path, "")
        h.update(path.encode() + b"\0" + block.encode() + b"\0")
        ranges = _added_ranges(block)
        n = sum(b - a + 1 for a, b in ranges)
        n += sum(1 for l in block.splitlines() if l.startswith("-") and not l.startswith("---"))
        total += n
        files.append({"path": path, "status": statuses.get(path, "M"), "added_ranges": ranges, "lines_changed": n})
    for path in sorted(untracked):
        if excluded(path):
            continue
        fp = root / path
        try:
            data = fp.read_bytes()
        except (IsADirectoryError, FileNotFoundError):
            continue
        h.update(path.encode() + b"\0U\0" + hashlib.sha256(data).hexdigest().encode() + b"\0")
        try:
            n_lines = data.decode("utf-8").count("\n") + 1
        except UnicodeDecodeError:
            n_lines = 0
        total += n_lines
        files.append({"path": path, "status": "U", "added_ranges": [[1, max(n_lines, 1)]], "lines_changed": n_lines})

    return {
        "root": str(root),
        "base": base,
        "head_sha": head_sha(root),
        "branch": current_branch(root),
        "files": files,
        "diff_hash": h.hexdigest(),
        "total_lines_changed": total,
    }


# ---------------------------------------------------------------- reports

def safe_branch(branch: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", branch)


def reports_dir(root: Path, branch: str) -> Path:
    return root / REPORTS_DIRNAME / safe_branch(branch)


def report_path(root: Path, branch: str, sha: str, ext: str = "json") -> Path:
    return reports_dir(root, branch) / f"{sha}.{ext}"


def load_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def dump_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
