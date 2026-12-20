/* screen_tour_context.jsx — N5 Onboarding Tour + N6 Project Context */

const TOUR = [
  { kind: "architecture_overview", title: "Architecture overview", icon: "Boxes",
    body: "**payments-api** is a Node + TypeScript service fronting Stripe. Requests enter through `src/server.ts`, pass middleware (auth, rate-limit), and route to `src/api/*`. Persistence is Postgres via a thin `db` client; Redis backs sessions and the new rate-limit buckets.", diagram: true },
  { kind: "critical_paths", title: "Critical paths", icon: "Activity",
    files: [{ p: "src/server.ts", d: "App bootstrap + middleware chain" }, { p: "src/api/public/index.ts", d: "Public router — unauthenticated surface" }, { p: "src/middleware/auth.ts", d: "Token validation, used by 14 routes" }, { p: "src/lib/redis.ts", d: "Shared Redis singleton — reuse this" }] },
  { kind: "how_to_run", title: "How to run locally", icon: "Command",
    steps: ["pnpm install", "cp .env.example .env  # add OPENAI + STRIPE keys", "docker compose up -d postgres redis", "pnpm dev  # http://localhost:3000"] },
  { kind: "guided_reading", title: "Guided reading path", icon: "ListChecks",
    reading: [{ p: "src/server.ts", why: "See the whole request lifecycle in one file" }, { p: "src/api/public/index.ts", why: "Understand the public contract before touching it" }, { p: "src/middleware/auth.ts", why: "Auth touches almost everything downstream" }] },
  { kind: "first_tasks", title: "First tasks", icon: "Target",
    tasks: [{ t: "Add a /health readiness probe", scope: "src/api/public/health.ts", cx: "Low" }, { t: "Backfill tests for the rate limiter", scope: "test/ratelimit.test.ts", cx: "Medium" }, { t: "Document the webhook signature flow", scope: "specs/", cx: "Low" }] },
];

function TourMermaid() {
  // simple hand-laid architecture diagram (boxes + arrows)
  const box = (x, y, w, label, c) => React.createElement("g", { key: label, transform: `translate(${x},${y})` },
    React.createElement("rect", { width: w, height: 34, rx: 7, fill: "var(--bg-surface)", stroke: c || "var(--border-strong)", strokeWidth: 1.25 }),
    React.createElement("text", { x: w / 2, y: 21, textAnchor: "middle", fontSize: 12, fontFamily: "JetBrains Mono, monospace", fill: "var(--text-primary)" }, label));
  const arrow = (x1, y1, x2, y2) => React.createElement("line", { key: x1 + "-" + x2 + y1, x1, y1, x2, y2, stroke: "var(--text-muted)", strokeWidth: 1.25, markerEnd: "url(#ah)" });
  return React.createElement("svg", { width: "100%", height: 180, viewBox: "0 0 560 180", style: { background: "var(--bg-primary)", borderRadius: 8, border: "1px solid var(--border)" } },
    React.createElement("defs", null, React.createElement("marker", { id: "ah", markerWidth: 8, markerHeight: 8, refX: 6, refY: 3, orient: "auto" }, React.createElement("path", { d: "M0,0 L6,3 L0,6", fill: "none", stroke: "var(--text-muted)", strokeWidth: 1.25 }))),
    box(20, 74, 90, "client", "var(--text-muted)"), arrow(112, 91, 158, 91),
    box(160, 74, 110, "server.ts", "var(--accent)"), arrow(272, 91, 318, 91),
    box(320, 30, 130, "middleware", "var(--warn)"), box(320, 120, 130, "api/public/*", "var(--accent)"),
    arrow(385, 64, 385, 116),
    box(470, 30, 70, "redis", "var(--ok)"), box(470, 120, 70, "postgres", "var(--ok)"),
    arrow(452, 47, 468, 47), arrow(452, 137, 468, 137));
}

function TourSection({ s }) {
  const [open, setOpen] = React.useState(true);
  return React.createElement("div", { id: s.kind, style: { border: "1px solid var(--border)", borderRadius: 10, background: "var(--bg-elevated)", marginBottom: 14, overflow: "hidden", scrollMarginTop: 16 } },
    React.createElement("div", { onClick: () => setOpen((o) => !o), style: { display: "flex", alignItems: "center", gap: 10, padding: "13px 16px", cursor: "pointer" } },
      React.createElement("div", { style: { width: 28, height: 28, borderRadius: 7, background: "var(--accent-bg)", color: "var(--accent)", display: "grid", placeItems: "center" } }, React.createElement(window.Icon[s.icon], { size: 15 })),
      React.createElement("h3", { style: { fontSize: 14.5, fontWeight: 600, flex: 1 } }, s.title),
      React.createElement(window.Icon.ChevronDown, { size: 16, style: { color: "var(--text-muted)", transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" } })),
    open && React.createElement("div", { style: { padding: "0 16px 16px" } },
      s.body && React.createElement("p", { style: { fontSize: 13.5, lineHeight: 1.6, color: "var(--text-secondary)", textWrap: "pretty" } }, window.mdLite(s.body)),
      s.diagram && React.createElement("div", { style: { marginTop: 12 } }, React.createElement(TourMermaid)),
      s.files && React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: 7, marginTop: 4 } }, s.files.map((f, i) =>
        React.createElement("div", { key: i, style: { display: "flex", alignItems: "center", gap: 10, padding: "8px 11px", borderRadius: 7, background: "var(--bg-surface)" } },
          React.createElement(window.Icon.FileText, { size: 13, style: { color: "var(--text-muted)" } }),
          React.createElement(window.MonoLink, null, f.p), React.createElement("span", { style: { fontSize: 12, color: "var(--text-secondary)", flex: 1 } }, "— " + f.d),
          React.createElement(window.Button, { kind: "ghost", size: "sm" }, "Open")))),
      s.steps && React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: 8, marginTop: 4 } }, s.steps.map((st, i) =>
        React.createElement("div", { key: i, style: { display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 7, background: "var(--code-bg)", border: "1px solid var(--border)" } },
          React.createElement("span", { className: "tnum", style: { fontSize: 11, color: "var(--text-muted)", width: 14 } }, i + 1),
          React.createElement("code", { className: "mono", style: { fontSize: 12, color: "var(--text-primary)", flex: 1 } }, st),
          React.createElement(window.Icon.Copy, { size: 13, style: { color: "var(--text-muted)", cursor: "pointer" } })))),
      s.reading && React.createElement("ol", { style: { margin: 0, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8, marginTop: 4 } }, s.reading.map((r, i) =>
        React.createElement("li", { key: i, style: { display: "flex", gap: 11, alignItems: "flex-start" } },
          React.createElement("span", { className: "tnum", style: { width: 20, height: 20, borderRadius: 99, background: "var(--accent-bg)", color: "var(--accent)", fontSize: 11, fontWeight: 700, display: "grid", placeItems: "center", flexShrink: 0, marginTop: 1 } }, i + 1),
          React.createElement("div", null, React.createElement(window.MonoLink, null, r.p), React.createElement("div", { style: { fontSize: 12.5, color: "var(--text-muted)", marginTop: 2 } }, r.why))))),
      s.tasks && React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 4 } }, s.tasks.map((t, i) =>
        React.createElement("div", { key: i, style: { padding: 12, borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg-surface)" } },
          React.createElement("div", { style: { fontSize: 13, fontWeight: 600, lineHeight: 1.35 } }, t.t),
          React.createElement("div", { className: "mono", style: { fontSize: 11, color: "var(--text-muted)", margin: "7px 0" } }, t.scope),
          React.createElement(window.Badge, { color: t.cx === "Low" ? "var(--ok)" : "var(--warn)", bg: "transparent", style: { border: "1px solid var(--border-strong)" } }, t.cx + " complexity"))))));
}

function ScreenTour({ h = 1200, empty }) {
  if (empty) return React.createElement(window.AppFrame, { active: "onboarding-tour", h, crumb: [{ label: "acme/payments-api", mono: true }, { label: "Onboarding Tour" }] },
    React.createElement(window.EmptyState, { icon: "Boxes", title: "Generate onboarding tour", body: "DevDigest indexes the repo and writes a guided tour: architecture, critical paths, how to run, a reading order, and first tasks. Takes 30–60s and ~5,000 tokens.", cta: "Generate onboarding tour" }));
  return React.createElement(window.AppFrame, { active: "onboarding-tour", h, crumb: [{ label: "acme/payments-api", mono: true }, { label: "Onboarding Tour" }] },
    React.createElement("div", { style: { display: "flex", gap: 28, padding: "24px 28px 40px", maxWidth: 1080, margin: "0 auto" } },
      React.createElement("div", { style: { width: 180, flexShrink: 0 } },
        React.createElement("div", { style: { position: "sticky", top: 16 } },
          React.createElement("div", { style: { fontSize: 10.5, fontWeight: 700, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 10 } }, "On this page"),
          TOUR.map((s, i) => React.createElement("a", { key: i, href: "#" + s.kind, style: { display: "block", fontSize: 12.5, color: i === 0 ? "var(--text-primary)" : "var(--text-secondary)", fontWeight: i === 0 ? 600 : 500, padding: "5px 0", borderLeft: "2px solid " + (i === 0 ? "var(--accent)" : "transparent"), paddingLeft: 11, marginLeft: -2 } }, s.title)))),
      React.createElement("div", { style: { flex: 1, minWidth: 0 } },
        React.createElement("div", { style: { display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 20 } },
          React.createElement("div", { style: { flex: 1 } },
            React.createElement("h1", { style: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" } }, "Onboarding for ", React.createElement("span", { className: "mono", style: { color: "var(--accent-text)" } }, "payments-api")),
            React.createElement("p", { style: { fontSize: 12.5, color: "var(--text-muted)", marginTop: 5 } }, "Generated from index of 12,450 files · last refreshed 2h ago")),
          React.createElement(window.Button, { kind: "ghost", size: "sm", icon: "RefreshCw" }, "Regenerate"),
          React.createElement(window.Button, { kind: "secondary", size: "sm", icon: "Link" }, "Share link")),
        TOUR.map((s, i) => React.createElement(TourSection, { key: i, s })))));
}
