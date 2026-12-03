#!/usr/bin/env python3
"""Point a PR's Demo section at the latest demo version (made by to-media.sh).

Usage (repo root):
  python3 .claude/skills/feature-demo-pr/scripts/pr-attach-demo.py <pr> <slug> [--apply]

- Reads docs/demos/<slug>/LATEST (e.g. "v3") and the PR's head branch.
- Rewrites ONLY the Demo block of the PR body: between the markers
  <!-- demo:start --> ... <!-- demo:end -->, or, if absent, the "## Demo"
  section up to the next "## " heading (the markers are added then).
- Keeps links to every earlier version ("Previous versions").
- Default is a DRY RUN that prints the new Demo block; --apply runs `gh pr edit`.
  The version files must already be pushed, or the GIF won't render.
"""
import json
import sys as _sys
_sys.dont_write_bytecode = True
import re
import subprocess
import sys
from pathlib import Path

START, END = "<!-- demo:start -->", "<!-- demo:end -->"


def sh(*args: str) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    apply = "--apply" in sys.argv
    if len(args) != 2:
        print(__doc__)
        return 2
    pr, slug = args
    root = Path(sh("git", "rev-parse", "--show-toplevel").strip())
    # .git is a FILE in a linked worktree, so ask git for its real directory.
    git_dir = Path(sh("git", "rev-parse", "--absolute-git-dir").strip())
    demos = root / "docs" / "demos" / slug
    latest_file = demos / "LATEST"
    if not latest_file.exists():
        print(f"no {latest_file.relative_to(root)} — run to-media.sh first", file=sys.stderr)
        return 1
    latest = latest_file.read_text().strip()
    if not re.fullmatch(r"v\d+", latest) or not (demos / latest / "demo.mp4").exists():
        print(f"bad LATEST {latest!r} (missing {slug}/{latest}/demo.mp4)", file=sys.stderr)
        return 1

    repo = json.loads(sh("gh", "repo", "view", "--json", "nameWithOwner"))["nameWithOwner"]
    info = json.loads(sh("gh", "pr", "view", pr, "--json", "body,headRefName"))
    body, branch = info["body"], info["headRefName"]
    base = f"https://github.com/{repo}"

    def urls(ver: str) -> tuple[str, str]:
        sub = f"docs/demos/{slug}" + ("" if ver == "v1-legacy" else f"/{ver}")
        return f"{base}/raw/{branch}/{sub}/demo.gif", f"{base}/blob/{branch}/{sub}/demo.mp4"

    # Every version on disk, newest first (a legacy root demo.mp4 is v1).
    versions = sorted(
        (int(p.name[1:]) for p in demos.glob("v[0-9]*") if p.is_dir() and p.name[1:].isdigit()),
        reverse=True,
    )
    gif, mp4 = urls(latest)
    lines = [
        START,
        f"**Demo {latest}** (latest)",
        "",
        f"![{slug} demo {latest}]({gif})",
        "",
        f"Full quality: [demo.mp4 ({latest})]({mp4})",
    ]
    older = [f"v{n}" for n in versions if f"v{n}" != latest]
    if (demos / "demo.mp4").exists():
        older.append("v1-legacy")
    if older:
        lines += ["", "Previous versions: " + " · ".join(
            f"[{'v1' if v == 'v1-legacy' else v}]({urls(v)[1]})" for v in older)]
    lines.append(END)
    block = "\n".join(lines)

    if START in body and END in body:
        new_body = body[: body.index(START)] + block + body[body.index(END) + len(END):]
    else:
        m = re.search(r"^## Demo[^\n]*\n", body, flags=re.M)
        if not m:
            print("PR body has no '## Demo' section and no demo markers", file=sys.stderr)
            return 1
        nxt = re.search(r"^## ", body[m.end():], flags=re.M)
        end = m.end() + (nxt.start() if nxt else len(body) - m.end())
        # First time: drop only the old video lines (image + "Full quality:"),
        # keep any prose in the section (e.g. what the video shows).
        kept = []
        for ln in body[m.end():end].splitlines():
            if ln.lstrip().startswith("!["):
                continue  # old GIF
            if ln.lstrip().startswith("Full quality:"):
                # drop only the old link; keep any sentence after it
                ln = re.sub(r"^\s*Full quality:\s*\[[^\]]*\]\([^)]*\)\.?\s*", "", ln)
                if not ln.strip():
                    continue
            kept.append(ln)
        rest = "\n".join(kept).strip("\n")
        new_body = body[: m.end()] + block + ("\n\n" + rest if rest else "") + "\n\n" + body[end:]

    print(block)
    old_lines, new_lines = set(body.splitlines()), set(new_body.splitlines())
    removed = [ln for ln in body.splitlines() if ln.strip() and ln not in new_lines]
    print(f"\nOutside the Demo block nothing changes. Lines changed or removed in the PR body ({len(removed)}):")
    for ln in removed:
        print(f"  - {ln[:140]}")
    if not apply:
        preview = git_dir / f"pr-{pr}-body.preview.md"
        preview.write_text(new_body)
        print(f"\n(dry run — full new body: {preview}; re-run with --apply to update the PR)")
        return 0
    tmp = git_dir / f"pr-{pr}-body.md"
    tmp.write_text(new_body)
    sh("gh", "pr", "edit", pr, "--body-file", str(tmp))
    tmp.unlink()
    print(f"\nPR #{pr} Demo section now points at {latest}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
