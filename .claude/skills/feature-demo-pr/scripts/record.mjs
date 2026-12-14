// Play a flow JSON in Chromium and record it. Usage: node record.mjs <flow.json> <outDir>
// Relative paths resolve against the skill folder. BASE comes from stack.sh.
import { readFileSync, mkdirSync, readdirSync, renameSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";

const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(SKILL, "package.json"))("playwright");
const at = (p) => (p.startsWith("/") ? p : join(SKILL, p));
// Repo root (evidence slides read real files from the repo).
const ROOT = resolve(SKILL, "../../..");

const [flowPath, outArg] = process.argv.slice(2);
if (!flowPath || !outArg) throw new Error("usage: record.mjs <flow.json> <outDir>");
const BASE = process.env.BASE;
if (!BASE) throw new Error("BASE not set (run via stack.sh)");
const flow = JSON.parse(readFileSync(at(flowPath), "utf8"));
const outDir = at(outArg);
mkdirSync(outDir, { recursive: true });

// Values the setup step only knows at run time (e.g. a repo id), written to <outDir>/vars.json.
const vars = existsSync(join(outDir, "vars.json")) ? JSON.parse(readFileSync(join(outDir, "vars.json"), "utf8")) : {};
for (const s of flow.steps)
  for (const k of ["path", "value", "contains"])
    if (typeof s[k] === "string")
      s[k] = s[k].replace(/\{(\w+)\}/g, (m, n) => {
        if (vars[n] !== undefined) return vars[n];
        // Only UPPER_CASE names are placeholders; other braces are literal text.
        if (/^[A-Z][A-Z0-9_]*$/.test(n))
          throw new Error(`unresolved ${m} in "${k}": run the flow's setup script first (writes ${join(outDir, "vars.json")})`);
        return m;
      });

const size = { width: 1440, height: 900 };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: size, recordVideo: { dir: outDir, size } });
const page = await context.newPage();
page.setDefaultTimeout(30_000);

async function caption(text) {
  await page.evaluate((t) => {
    let el = document.getElementById("__demo_caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "__demo_caption";
      el.style.cssText =
        "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;" +
        "background:rgba(17,17,17,.88);color:#fff;font:600 18px/1.4 system-ui,sans-serif;" +
        "padding:10px 18px;border-radius:10px;pointer-events:none;max-width:80%;text-align:center";
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}

function locate(s) {
  // `within: "dialog"` scopes to the open modal/drawer; `nth` picks the n-th match.
  const root = s.within ? page.getByRole(s.within).last() : page;
  let l;
  if (s.role) l = root.getByRole(s.role, s.name === undefined ? {} : { name: s.regex ? new RegExp(s.name) : s.name, exact: s.exact });
  else if (s.label) l = root.getByLabel(s.label, { exact: s.exact });
  else if (s.placeholder) l = root.getByPlaceholder(s.placeholder, { exact: s.exact });
  else if (s.testId) l = root.getByTestId(s.testId);
  else if (s.title) l = root.getByTitle(s.title, { exact: s.exact });
  else l = root.getByText(s.regex ? new RegExp(s.text) : s.text, { exact: s.exact });
  return s.nth !== undefined ? l.nth(s.nth) : l.first();
}

// Requests to EVIL_HOST and alert() dialogs are recorded so `checkNoExec` can
// prove an imported skill's <script>/<img>/remote image never ran or loaded.
const EVIL_HOST = "127.0.0.1:9";
const evilRequests = [];
const alerts = [];
page.on("request", (r) => r.url().includes(EVIL_HOST) && evilRequests.push(r.url()));
page.on("dialog", async (d) => {
  if (d.type() === "alert") alerts.push(d.message());
  await d.accept();
});

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Evidence slide: renders REAL lines read from repo files at record time (no
// hand-typed text), e.g. a skill's frontmatter or a self-review report.
async function evidence(s) {
  const blocks = s.items.map((it) => {
    const path = join(ROOT, it.file);
    if (!existsSync(path)) throw new Error(`evidence file missing: ${it.file}`);
    const lines = readFileSync(path, "utf8").split("\n");
    const re = it.match ? new RegExp(it.match) : null;
    const picked = (re ? lines.filter((l) => re.test(l)) : lines.slice(0, it.head ?? 12)).slice(0, it.max ?? 12);
    if (picked.length === 0) throw new Error(`evidence: no line in ${it.file} matches ${it.match}`);
    return `<div class=b><div class=f>${esc(it.file)}${it.label ? ` — ${esc(it.label)}` : ""}</div><pre>${picked.map(esc).join("\n")}</pre></div>`;
  });
  await page.setContent(`<!doctype html><meta charset=utf-8><style>
    body{margin:0;background:#0f0f10;color:#eee;font:15px/1.5 system-ui,sans-serif;padding:48px 64px}
    h1{font-size:26px;margin:0 0 8px} p{color:#aaa;margin:0 0 24px}
    .b{border:1px solid #333;border-radius:10px;margin:0 0 18px;background:#17171a}
    .f{font:600 13px ui-monospace,monospace;color:#8ab4ff;padding:10px 14px;border-bottom:1px solid #333}
    pre{margin:0;padding:12px 14px;font:13px/1.55 ui-monospace,monospace;white-space:pre-wrap;color:#e8e8e8}
  </style><h1>${esc(s.title)}</h1><p>${esc(s.subtitle ?? "Real file contents, read at record time.")}</p>${blocks.join("")}`);
}

let failed = null;
for (const [i, s] of flow.steps.entries()) {
  const tag = `#${i + 1} ${s.do}${s.note ? ` (${s.note})` : ""}`;
  try {
    if (s.do === "goto") await page.goto(BASE + s.path);
    else if (s.do === "click") await locate(s).first().click();
    else if (s.do === "waitText") await locate(s).first().waitFor({ state: "visible", timeout: s.timeout });
    else if (s.do === "waitUrl") await page.waitForURL((u) => u.href.includes(s.contains), { timeout: s.timeout });
    else if (s.do === "drag") await locate(s).dragTo(locate(s.to));
    else if (s.do === "press") await page.keyboard.press(s.key);
    else if (s.do === "scrollTo") await locate(s).scrollIntoViewIfNeeded();
    else if (s.do === "back") await page.goBack();
    else if (s.do === "caption") await caption(s.text);
    else if (s.do === "pause") await page.waitForTimeout(s.ms);
    else if (s.do === "fill") {
      const l = locate(s);
      await l.click();
      if (s.append) await l.press("End").then(() => l.pressSequentially(s.value, { delay: 15 }));
      else await l.fill(s.value);
    } else if (s.do === "select") await locate(s).selectOption(s.value);
    else if (s.do === "upload")
      await locate(s).setInputFiles({ name: s.name, mimeType: s.mimeType ?? "text/markdown", buffer: Buffer.from(s.content) });
    else if (s.do === "checkNoExec") {
      const pwned = await page.evaluate(() => window.__pwned ?? null);
      const dom = await page.evaluate((host) => ({
        imgs: [...document.querySelectorAll("img")].filter((i) => i.src.includes(host)).length,
        jsLinks: [...document.querySelectorAll("a")].filter((a) => a.href.startsWith("javascript:")).length,
      }), EVIL_HOST);
      const ok = !pwned && alerts.length === 0 && evilRequests.length === 0 && dom.imgs + dom.jsLinks === 0;
      const msg = `window.__pwned=${pwned} · alerts=${alerts.length} · requests to ${EVIL_HOST}=${evilRequests.length} · <img>=${dom.imgs} · javascript: links=${dom.jsLinks}`;
      if (!ok) throw new Error(`imported content executed or fetched: ${msg}`);
      await caption(`Verified in the browser: ${msg}`);
    } else if (s.do === "evidence") await evidence(s);
    else if (s.do === "exec") {
      // Run a real command (cwd = repo root, same isolated-stack env) while the
      // video keeps recording; a non-zero exit fails the flow.
      const code = await new Promise((res) => {
        const p = spawn(s.cmd[0], s.cmd.slice(1), { cwd: ROOT, env: process.env, stdio: "inherit" });
        p.on("close", res);
      });
      if (code !== 0) throw new Error(`exec ${s.cmd.join(" ")} exited ${code}`);
    }
    else throw new Error(`unknown step ${s.do}`);
    console.log(`ok   ${tag}`);
  } catch (e) {
    console.error(`FAIL ${tag}: ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: join(outDir, "failure.png") });
    failed = tag;
    break;
  }
}

await context.close();
await browser.close();
const vid = readdirSync(outDir).find((f) => f.endsWith(".webm") && f !== "raw.webm");
if (vid) renameSync(join(outDir, vid), join(outDir, "raw.webm"));
if (failed) { console.error(`flow failed at ${failed}; see ${outDir}/failure.png`); process.exit(1); }
console.log(`video: ${join(outDir, "raw.webm")}`);
