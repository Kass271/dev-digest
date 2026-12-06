#!/usr/bin/env bash
# MCP Inspector CLI smoke test (plan S6): tools/list + one read-only call over stdio.
# Needs the built server (npm run build / npm ci) and, for list_agents, a running dev API.
set -euo pipefail
cd "$(dirname "$0")/.."
ENTRY="dist/index.js"
[ -f "$ENTRY" ] || { echo "smoke: $ENTRY missing — run npm run build" >&2; exit 1; }
INSPECTOR="npx --yes @modelcontextprotocol/inspector@2.18.0 --cli"

echo "== tools/list" >&2
$INSPECTOR node "$ENTRY" --method tools/list | node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const names = JSON.parse(s).tools.map((t) => t.name);
    console.log(names.join(", "));
    if (names.length !== 5) { console.error("smoke: expected 5 tools"); process.exit(1); }
  });'

echo "== tools/call list_agents" >&2
$INSPECTOR node "$ENTRY" --method tools/call --tool-name list_agents | node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const r = JSON.parse(s);
    if (r.isError) { console.error("smoke: list_agents failed: " + r.content?.[0]?.text); process.exit(1); }
    console.log("agents: " + r.structuredContent.count);
  });'
echo "smoke: OK" >&2
