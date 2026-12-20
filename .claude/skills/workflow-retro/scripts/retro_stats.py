#!/usr/bin/env python3
"""Deterministic session statistics for the workflow-retro skill (Deep Analysis mode).

Reads a Claude Code session transcript and its subagent transcripts:
  ~/.claude/projects/<project-slug>/<session>.jsonl
  ~/.claude/projects/<project-slug>/<session>/subagents/agent-<id>.jsonl (+ .meta.json)

and reports per agent: tokens (fresh input, cache write, cache read, output), turns, models,
tool calls, tool errors, duration and peak context; the agent launch order; and duplication
signals (the same file read, command run, URL fetched or query searched more than once).

Read-only. Never prints prompts or message text: only counts, tool names, file paths,
commands (truncated) and URLs. Home paths are shortened to "~".

Usage:
  retro_stats.py [--session ID|latest] [--project-dir DIR] [--since ISO] [--until ISO]
                 [--out DIR] [--top N]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HOME = str(Path.home())


def short(text: str) -> str:
    return text.replace(HOME, "~") if isinstance(text, str) else text


SECRET_PATTERNS = [
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)"), "[REDACTED]"),
    (re.compile(r"\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}"
                r"|AKIA[0-9A-Z]{12,}|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}|xox[abposr]-[A-Za-z0-9-]{8,}"
                r"|glpat-[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"), "[REDACTED]"),
    (re.compile(r"\b([a-z][a-z0-9+.-]*://)[^\s/@]+@", re.I), r"\1[REDACTED]@"),
    (re.compile(r"\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}", re.I), r"\1 [REDACTED]"),
    (re.compile(r"""(\s(?:-u|--user|--password|--token|--api-key)[\s=]+)["']?[^\s"']+"""), r"\1[REDACTED]"),
    (re.compile(r"""([A-Za-z0-9_-]*(?:key|token|secret|password|passwd)[A-Za-z0-9_-]*)\s*[=:]\s*["']?[^\s"',;&]+""", re.I),
     r"\1=[REDACTED]"),
]


def redact(text: str) -> str:
    """Best-effort secret scrubber: stats files feed a committed ledger."""
    for pattern, repl in SECRET_PATTERNS:
        text = pattern.sub(repl, text)
    return text


def project_slug(cwd: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "-", cwd)


def default_project_dir() -> Path:
    cwd = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    return Path(HOME) / ".claude" / "projects" / project_slug(cwd)


def pick_session(project_dir: Path, session: str) -> Path:
    if session != "latest":
        path = project_dir / f"{session}.jsonl"
        if not path.is_file():
            sys.exit(f"retro_stats: no transcript {short(str(path))}")
        return path
    files = sorted(project_dir.glob("*.jsonl"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not files:
        sys.exit(f"retro_stats: no transcripts in {short(str(project_dir))}")
    return files[0]


def in_window(ts: str | None, since: str | None, until: str | None) -> bool:
    if not ts:
        return since is None and until is None
    if since and ts < since:
        return False
    if until and ts > until:
        return False
    return True


def read_jsonl(path: Path):
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError:
                continue


def summarize(path: Path, since: str | None, until: str | None, events: list, who: str) -> dict:
    """Token and tool statistics for one transcript. Appends tool events to `events`."""
    usage_by_msg: dict[str, dict] = {}
    model_by_msg: dict[str, str] = {}
    tools = Counter()
    errors = Counter()
    tool_names: dict[str, str] = {}
    agent_calls: list[dict] = []
    first_ts = last_ts = None

    for rec in read_jsonl(path):
        ts = rec.get("timestamp")
        if not in_window(ts, since, until):
            continue
        if ts:
            first_ts = ts if first_ts is None or ts < first_ts else first_ts
            last_ts = ts if last_ts is None or ts > last_ts else last_ts
        msg = rec.get("message")
        if not isinstance(msg, dict):
            continue
        content = msg.get("content")
        if rec.get("type") == "assistant":
            mid = msg.get("id") or rec.get("uuid")
            if isinstance(msg.get("usage"), dict):
                usage_by_msg[mid] = msg["usage"]  # streamed chunks repeat usage; keep the last
            if msg.get("model"):
                model_by_msg[mid] = msg["model"]
            for block in content if isinstance(content, list) else []:
                if block.get("type") != "tool_use":
                    continue
                name = block.get("name", "?")
                tools[name] += 1
                tool_names[block.get("id", "")] = name
                inp = block.get("input") or {}
                events.append({"who": who, "tool": name, "input": inp, "ts": ts})
                if name in ("Agent", "Task"):
                    agent_calls.append({
                        "tool_use_id": block.get("id"),
                        "subagent_type": inp.get("subagent_type") or "general-purpose",
                        "description": inp.get("description", ""),
                        "background": bool(inp.get("run_in_background")),
                        "model": inp.get("model"),
                        "ts": ts,
                    })
        elif rec.get("type") == "user":
            for block in content if isinstance(content, list) else []:
                if block.get("type") == "tool_result" and block.get("is_error"):
                    errors[tool_names.get(block.get("tool_use_id", ""), "?")] += 1

    totals = Counter()
    peak = 0
    for u in usage_by_msg.values():
        fresh = int(u.get("input_tokens") or 0)
        write = int(u.get("cache_creation_input_tokens") or 0)
        read = int(u.get("cache_read_input_tokens") or 0)
        out = int(u.get("output_tokens") or 0)
        totals["input"] += fresh
        totals["cache_write"] += write
        totals["cache_read"] += read
        totals["output"] += out
        peak = max(peak, fresh + write + read)
    total = sum(totals.values())
    prompt_side = totals["input"] + totals["cache_write"] + totals["cache_read"]
    return {
        "turns": len(usage_by_msg),
        "models": sorted(Counter(model_by_msg.values())),
        "tokens": {**totals, "total": total},
        "cache_hit_ratio": round(totals["cache_read"] / prompt_side, 3) if prompt_side else None,
        "peak_context": peak,
        "tool_calls": dict(tools.most_common()),
        "tool_errors": dict(errors.most_common()),
        "first_ts": first_ts,
        "last_ts": last_ts,
        "agent_calls": agent_calls,
    }


def duplication(events: list, top: int) -> dict:
    reads = defaultdict(list)
    commands = defaultdict(list)
    fetches = defaultdict(list)
    searches = defaultdict(list)
    for ev in events:
        inp, who = ev["input"], ev["who"]
        if ev["tool"] == "Read" and inp.get("file_path"):
            key = short(inp["file_path"])
            if inp.get("offset") or inp.get("limit"):
                key += f" [{inp.get('offset', 0)}+{inp.get('limit', '')}]"
            reads[key].append(who)
        elif ev["tool"] == "Bash" and inp.get("command"):
            commands[redact(short(inp["command"])).strip()[:160]].append(who)
        elif ev["tool"] == "WebFetch" and inp.get("url"):
            fetches[redact(inp["url"])].append(who)
        elif ev["tool"] == "WebSearch" and inp.get("query"):
            searches[redact(inp["query"].strip()).lower()].append(who)

    def repeated(table):
        rows = [
            {"item": k, "count": len(v), "by": dict(Counter(v))}
            for k, v in table.items() if len(v) > 1
        ]
        rows.sort(key=lambda r: (-r["count"], r["item"]))
        return rows

    all_reads = repeated(reads)
    return {
        "repeated_reads": all_reads[:top],
        # filter before the cut, so shared reads below the top N are not lost
        "reads_by_several_agents": [r for r in all_reads if len(r["by"]) > 1][:top],
        "repeated_commands": repeated(commands)[:top],
        "repeated_fetches": repeated(fetches)[:top],
        "repeated_searches": repeated(searches)[:top],
    }


def collect(session_path: Path, since: str | None, until: str | None, top: int) -> dict:
    events: list = []
    main = summarize(session_path, since, until, events, "main")
    calls = {c["tool_use_id"]: c for c in main["agent_calls"]}

    agents = []
    sub_dir = session_path.with_suffix("") / "subagents"
    for path in sorted(sub_dir.glob("agent-*.jsonl")) if sub_dir.is_dir() else []:
        meta_path = path.with_suffix(".meta.json")
        meta = json.loads(meta_path.read_text()) if meta_path.is_file() else {}
        agent_id = path.stem.removeprefix("agent-")
        call = calls.get(meta.get("toolUseId"), {})
        label = meta.get("agentType") or call.get("subagent_type") or "unknown"
        stats = summarize(path, since, until, events, f"{label}#{agent_id[:6]}")
        if stats["turns"] == 0:
            continue  # outside the window
        agents.append({
            "agent_id": agent_id,
            "agent_type": label,
            "description": meta.get("description") or call.get("description", ""),
            "requested_model": meta.get("model") or call.get("model"),
            "background": call.get("background"),
            "parent": "main" if meta.get("toolUseId") in calls else "unknown (resumed or nested)",
            **{k: v for k, v in stats.items() if k != "agent_calls"},
        })
    agents.sort(key=lambda a: a["first_ts"] or "")
    for i, a in enumerate(agents, 1):
        a["order"] = i

    grand = Counter(main["tokens"])
    by_type: dict[str, Counter] = defaultdict(Counter)
    for a in agents:
        grand.update(a["tokens"])
        by_type[a["agent_type"]].update({"runs": 1, **a["tokens"]})
    main_out = {k: v for k, v in main.items() if k != "agent_calls"}
    return {
        "session": session_path.stem,
        "transcript": short(str(session_path)),
        "window": {"since": since, "until": until},
        "main": main_out,
        "agent_calls_from_main": len(main["agent_calls"]),
        "agents": agents,
        "by_agent_type": {k: dict(v) for k, v in sorted(by_type.items())},
        "totals": dict(grand),
        "duplication": duplication(events, top),
    }


def fmt(n) -> str:
    return f"{n:,}" if isinstance(n, int) else ("—" if n is None else str(n))


def to_markdown(s: dict) -> str:
    t = s["totals"]
    lines = [
        f"# Session stats — {s['session']}",
        f"Window: {s['window']['since'] or 'start'} → {s['window']['until'] or 'end'} · "
        f"main turns {s['main']['turns']} · subagents {len(s['agents'])} "
        f"(Agent calls from main: {s['agent_calls_from_main']})",
        "",
        "## Tokens",
        "| Who | Model | Turns | Fresh input | Cache write | Cache read | Output | Total | Cache hit | Peak ctx | Tools | Errors |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]

    def row(who, st):
        tk = st["tokens"]
        return (f"| {who} | {', '.join(st['models']) or '—'} | {st['turns']} | {fmt(tk.get('input', 0))} | "
                f"{fmt(tk.get('cache_write', 0))} | {fmt(tk.get('cache_read', 0))} | {fmt(tk.get('output', 0))} | "
                f"{fmt(tk.get('total', 0))} | {fmt(st['cache_hit_ratio'])} | {fmt(st['peak_context'])} | "
                f"{sum(st['tool_calls'].values())} | {sum(st['tool_errors'].values())} |")

    lines.append(row("main", s["main"]))
    for a in s["agents"]:
        lines.append(row(f"{a['order']}. {a['agent_type']} — {a['description'][:40]}", a))
    lines.append(f"| **all** | | | {fmt(t.get('input', 0))} | {fmt(t.get('cache_write', 0))} | "
                 f"{fmt(t.get('cache_read', 0))} | {fmt(t.get('output', 0))} | **{fmt(t.get('total', 0))}** | | | | |")
    lines += ["", "## By agent type", "| Agent type | Runs | Total tokens | Output |", "|---|---|---|---|"]
    for k, v in s["by_agent_type"].items():
        lines.append(f"| {k} | {v.get('runs', 0)} | {fmt(v.get('total', 0))} | {fmt(v.get('output', 0))} |")
    lines += ["", "## Launch order", "| # | Agent | Start | End | Background | Requested model |", "|---|---|---|---|---|---|"]
    for a in s["agents"]:
        lines.append(f"| {a['order']} | {a['agent_type']} | {a['first_ts']} | {a['last_ts']} | "
                     f"{a['background']} | {a['requested_model'] or '—'} |")
    d = s["duplication"]
    lines += ["", "## Duplication signals"]
    for key, title in (("reads_by_several_agents", "Files read by several agents"),
                       ("repeated_reads", "Files read more than once"),
                       ("repeated_commands", "Commands run more than once"),
                       ("repeated_fetches", "URLs fetched more than once"),
                       ("repeated_searches", "Searches repeated")):
        lines.append(f"### {title}")
        rows = d[key]
        if not rows:
            lines.append("None")
        for r in rows:
            by = ", ".join(f"{k}×{v}" for k, v in r["by"].items())
            lines.append(f"- {r['count']}× `{r['item']}` — {by}")
    return "\n".join(lines) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--session", default="latest")
    ap.add_argument("--project-dir", type=Path, default=None)
    ap.add_argument("--since")
    ap.add_argument("--until")
    ap.add_argument("--out", type=Path)
    ap.add_argument("--top", type=int, default=15)
    args = ap.parse_args(argv)

    project_dir = args.project_dir or default_project_dir()
    stats = collect(pick_session(project_dir, args.session), args.since, args.until, args.top)
    md = to_markdown(stats)
    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "stats.json").write_text(json.dumps(stats, indent=2))
        (args.out / "stats.md").write_text(md)
    sys.stdout.write(md)
    return 0


if __name__ == "__main__":
    sys.exit(main())
