#!/usr/bin/env python3
"""Route the changed files to review domains and project skills.

Usage: python3 route.py [--base REF]
Prints JSON: scope summary, domains {name: {files, skills, insights, lines, chunks}},
docs_only, large_diff, unrouted_skills (skills on disk that no rule mentions).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import SKILL_DIR, any_match, load_json, scope  # noqa: E402


def route(sc: dict, routing: dict) -> dict:
    rules = routing["rules"]
    domains: dict[str, dict] = {}
    global_skills: list[str] = []
    for r in rules:
        if r["domain"] == "*":
            global_skills += r["skills"]

    for f in sc["files"]:
        path = f["path"]
        hit = False
        for r in rules:
            if r["domain"] == "*" or not any_match(path, r["paths"]):
                continue
            hit = True
            d = domains.setdefault(r["domain"], {"files": [], "skills": [], "lines": 0})
            if path not in d["files"]:
                d["files"].append(path)
                d["lines"] += f["lines_changed"]
            for s in r["skills"]:
                if s not in d["skills"]:
                    d["skills"].append(s)
        if not hit:
            d = domains.setdefault("other", {"files": [], "skills": [], "lines": 0})
            d["files"].append(path)
            d["lines"] += f["lines_changed"]

    for name, d in domains.items():
        for s in global_skills:
            if s not in d["skills"]:
                d["skills"].append(s)
        d["insights"] = routing["insights"].get(name)
        # Split big domains into review chunks of whole files.
        chunks, cur, n = [], [], 0
        sizes = {f["path"]: f["lines_changed"] for f in sc["files"]}
        for p in d["files"]:
            if cur and n + sizes.get(p, 0) > routing["chunk_lines"]:
                chunks.append(cur)
                cur, n = [], 0
            cur.append(p)
            n += sizes.get(p, 0)
        if cur:
            chunks.append(cur)
        d["chunks"] = chunks

    referenced = {s for r in rules for s in r["skills"]}
    skills_root = SKILL_DIR.parent
    on_disk = sorted(p.parent.name for p in skills_root.glob("*/SKILL.md"))
    unrouted = [
        s for s in on_disk if s not in referenced and s not in routing["not_for_review"]
    ]
    missing = sorted(s for s in referenced if s not in on_disk)

    paths = [f["path"] for f in sc["files"]]
    docs_only = bool(paths) and all(any_match(p, routing["docs_only_globs"]) for p in paths)
    return {
        "base": sc["base"],
        "head_sha": sc["head_sha"],
        "branch": sc["branch"],
        "diff_hash": sc["diff_hash"],
        "file_count": len(paths),
        "total_lines_changed": sc["total_lines_changed"],
        "large_diff": sc["total_lines_changed"] > routing["large_diff_lines"],
        "docs_only": docs_only,
        "domains": domains,
        "unrouted_skills": unrouted,
        "missing_skills": missing,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None, help="base ref (default: origin/main)")
    args = ap.parse_args()
    routing = load_json(SKILL_DIR / "routing.json")
    print(json.dumps(route(scope(base_ref=args.base), routing), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
