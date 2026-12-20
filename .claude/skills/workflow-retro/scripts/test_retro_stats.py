#!/usr/bin/env python3
"""Tests for retro_stats.py. Run: python3 .claude/skills/workflow-retro/scripts/test_retro_stats.py"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import retro_stats as rs  # noqa: E402


def assistant(mid, ts, usage, tools=(), model="claude-opus-5-5"):
    content = [{"type": "tool_use", "id": tid, "name": name, "input": inp} for tid, name, inp in tools]
    return {"type": "assistant", "timestamp": ts,
            "message": {"id": mid, "model": model, "usage": usage, "content": content}}


def tool_result(ts, tid, is_error=False):
    return {"type": "user", "timestamp": ts,
            "message": {"content": [{"type": "tool_result", "tool_use_id": tid, "is_error": is_error}]}}


def usage(i=1, w=10, r=100, o=5):
    return {"input_tokens": i, "cache_creation_input_tokens": w, "cache_read_input_tokens": r, "output_tokens": o}


def write_jsonl(path, records):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(json.dumps(r) for r in records) + "\n")


class RetroStatsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.session = root / "s1.jsonl"
        write_jsonl(self.session, [
            # one streamed message split over two lines: usage must be counted once
            assistant("m1", "2026-12-13T10:00:00Z", usage(), [("t1", "Read", {"file_path": "/repo/a.ts"})]),
            assistant("m1", "2026-12-13T10:00:01Z", usage(), [("t2", "Agent", {"subagent_type": "researcher", "description": "Find X"})]),
            tool_result("2026-12-13T10:00:02Z", "t1", is_error=True),
            assistant("m2", "2026-12-13T10:05:00Z", usage(o=7), [("t3", "Bash", {"command": "pnpm test"})]),
            assistant("m3", "2026-12-13T10:06:00Z", usage(o=1), [("t4", "Bash", {"command": "pnpm test"})]),
            assistant("m9", "2026-12-13T12:00:00Z", usage(o=1000)),  # outside the --until window
        ])
        write_jsonl(root / "s1" / "subagents" / "agent-abc123.jsonl", [
            assistant("s1", "2026-12-13T10:01:00Z", usage(r=50, o=3),
                      [("u1", "Read", {"file_path": "/repo/a.ts"}), ("u2", "WebFetch", {"url": "https://x.dev"})],
                      model="claude-sonnet-5-5"),
            assistant("s2", "2026-12-13T10:02:00Z", usage(r=60, o=4), [("u3", "WebFetch", {"url": "https://x.dev"})],
                      model="claude-sonnet-5-5"),
        ])
        (root / "s1" / "subagents" / "agent-abc123.meta.json").write_text(
            json.dumps({"agentType": "researcher", "description": "Find X", "toolUseId": "t2", "model": "sonnet"}))
        self.stats = rs.collect(self.session, None, "2026-12-13T11:00:00Z", 10)

    def tearDown(self):
        self.tmp.cleanup()

    def test_streamed_message_counted_once_and_window_applied(self):
        main = self.stats["main"]
        self.assertEqual(main["turns"], 3)
        self.assertEqual(main["tokens"]["output"], 5 + 7 + 1)
        self.assertEqual(main["tokens"]["total"], 3 * (1 + 10 + 100) + 13)

    def test_subagent_attributed_and_totals_summed(self):
        [agent] = self.stats["agents"]
        self.assertEqual(agent["agent_type"], "researcher")
        self.assertEqual(agent["parent"], "main")
        self.assertEqual(agent["models"], ["claude-sonnet-5-5"])
        self.assertEqual(agent["order"], 1)
        self.assertEqual(self.stats["totals"]["output"], 13 + 3 + 4)
        self.assertEqual(self.stats["by_agent_type"]["researcher"]["runs"], 1)

    def test_tool_errors_and_cache_ratio(self):
        main = self.stats["main"]
        self.assertEqual(main["tool_errors"], {"Read": 1})
        self.assertAlmostEqual(main["cache_hit_ratio"], round(300 / 333, 3))

    def test_duplication_signals(self):
        d = self.stats["duplication"]
        self.assertEqual(d["reads_by_several_agents"][0]["item"], "/repo/a.ts")
        self.assertEqual(d["repeated_commands"][0], {"item": "pnpm test", "count": 2, "by": {"main": 2}})
        self.assertEqual(d["repeated_fetches"][0]["count"], 2)

    def test_markdown_has_no_message_text_and_shortens_home(self):
        self.assertEqual(rs.short(str(Path.home()) + "/x"), "~/x")
        md = rs.to_markdown(self.stats)
        self.assertIn("| **all** |", md)
        self.assertIn("researcher", md)

    def test_secrets_are_redacted_from_commands_and_urls(self):
        secrets = ["sk-abcdefghij1234", "hunter2hunter2", "ghp_abcdefghij1234", "s3cr3tvalue", "pa55word"]
        events = [
            {"who": "main", "tool": "Bash", "input": {"command": c}}
            for c in (
                f"OPENAI_API_KEY={secrets[0]} pnpm test",
                f"curl -H 'Authorization: Bearer {secrets[1]}' https://x.dev",
                f"git clone https://{secrets[2]}@github.com/a/b",
                f"login --password {secrets[4]}",
            )
        ] + [{"who": "main", "tool": "WebFetch", "input": {"url": f"https://x.dev/?token={secrets[3]}&a=1"}}]
        out = json.dumps(rs.duplication(events * 2, 10))
        for secret in secrets:
            self.assertNotIn(secret, out)
        self.assertIn("[REDACTED]", out)
        self.assertIn("&a=1", out)

    def test_shared_reads_are_filtered_before_the_top_cut(self):
        def read(who, path):
            return {"who": who, "tool": "Read", "input": {"file_path": path}}
        events = [read("main", "/solo.ts")] * 3 + [read("main", "/shared.ts"), read("x", "/shared.ts")]
        d = rs.duplication(events, 1)
        self.assertEqual([r["item"] for r in d["repeated_reads"]], ["/solo.ts"])
        self.assertEqual([r["item"] for r in d["reads_by_several_agents"]], ["/shared.ts"])

    def test_project_slug(self):
        self.assertEqual(rs.project_slug("/Users/a/agentic_eng/dev-digest"), "-Users-a-agentic-eng-dev-digest")


if __name__ == "__main__":
    unittest.main()
