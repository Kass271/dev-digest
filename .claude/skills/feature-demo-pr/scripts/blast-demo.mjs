// Helpers for the blast-radius demo flow (run via the flow's `exec` step, cwd = repo root).
//   node blast-demo.mjs wait-index <owner/name>          — wait until the repo's index is "full"
//   node blast-demo.mjs mcp-call <owner/name> <pr> <out>  — call get_blast_radius through the
//       real built MCP server (mcp/dist) over stdio and write the tool's text result to <out>
// API_PORT comes from stack.sh (the isolated demo API).
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";

const API = `http://127.0.0.1:${process.env.API_PORT ?? 3121}`;
const [mode, repo, pr, out] = process.argv.slice(2);
const get = async (p) => (await fetch(API + p)).json();

if (mode === "wait-index") {
  const deadline = Date.now() + 10 * 60_000;
  for (;;) {
    const r = (await get("/repos")).find((x) => x.full_name === repo);
    const s = r ? await get(`/repos/${r.id}/index-state`) : null;
    if (s?.status === "full") { console.log(`index full: ${s.filesIndexed} files`); break; }
    if (Date.now() > deadline) { console.error(`index not full: ${JSON.stringify(s)}`); process.exit(1); }
    await new Promise((r) => setTimeout(r, 2000));
  }
} else if (mode === "mcp-call") {
  const root = resolve(".");
  const req = createRequire(join(root, "mcp", "package.json"));
  const { Client } = req("@modelcontextprotocol/client");
  const { StdioClientTransport } = req("@modelcontextprotocol/client/stdio");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(root, "mcp", "dist", "index.js")],
    env: { ...process.env, DEVDIGEST_API_URL: API },
    stderr: "ignore",
  });
  const client = new Client({ name: "blast-demo", version: "1.0.0" });
  await client.connect(transport);
  const r = await client.callTool({ name: "get_blast_radius", arguments: { repo, pr: Number(pr) } });
  await client.close();
  if (r.isError) { console.error(r.content?.[0]?.text); process.exit(1); }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(JSON.parse(r.content[0].text), null, 2) + "\n");
  console.log(`wrote ${out}`);
} else {
  console.error("usage: blast-demo.mjs wait-index <repo> | mcp-call <repo> <pr> <out>");
  process.exit(2);
}
