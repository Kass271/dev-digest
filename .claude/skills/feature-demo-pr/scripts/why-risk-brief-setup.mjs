// Slow preparation for the why-risk-brief flow, run before recording (stack.sh sets API_PORT):
// adds and indexes the real repo, loads PR #1 and #5, derives PR #1's intent and picks an
// OpenRouter model for Risk Brief. Writes <outDir>/vars.json for record.mjs.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const API = `http://127.0.0.1:${process.env.API_PORT ?? 3121}`;
const outDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", process.argv[2]);
const call = async (method, path, body) => {
  const r = await fetch(API + path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}`);
  return r.json();
};

await call("POST", "/repos", { url: "https://github.com/Kass271/dev-digest" });
let repo;
for (const deadline = Date.now() + 10 * 60_000; ; await new Promise((r) => setTimeout(r, 2000))) {
  repo = (await call("GET", "/repos")).find((x) => x.full_name === "Kass271/dev-digest");
  if (repo && (await call("GET", `/repos/${repo.id}/index-state`)).status === "full") break;
  if (Date.now() > deadline) throw new Error("index not full");
}
await call("POST", `/repos/${repo.id}/refresh`);
const pulls = await call("GET", `/repos/${repo.id}/pulls`);
for (const n of [1, 5]) await call("GET", `/pulls/${pulls.find((p) => p.number === n).id}`);
await call("POST", `/pulls/${pulls.find((p) => p.number === 1).id}/intent`, {});
await call("PUT", "/settings", {
  feature_models: { risk_brief: { provider: "openrouter", model: "deepseek/deepseek-v4-flash" } },
});
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "vars.json"), JSON.stringify({ REPO: repo.id }));
console.log("setup done");
