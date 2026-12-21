import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClientProvider } from "@tanstack/react-query";
import type { EvalAlert, EvalDashboard } from "@devdigest/shared";
import evalMsgs from "../../../../../../messages/en/eval.json";
import evalUi from "../../../../../../messages/en/evalUi.json";
import { makeQueryClient, mockFetch } from "../../../../../test/render";
import { summary } from "../../../../../components/eval/test-utils";
import { alertSentence, parseDays } from "./helpers";
import { AgentEvalDashboard } from "./AgentEvalDashboard";

let query = "";
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  query = "";
  push.mockReset();
  replace.mockReset();
});

const AGENT = { id: "a1", name: "Security Reviewer", provider: "openai", model: "gpt-4.1", enabled: true };

const REGRESSION: EvalAlert = {
  kind: "regression",
  agent_version: 7,
  previous_version: 6,
  metrics: [
    { metric: "precision", delta: -0.02 },
    { metric: "recall", delta: 0.04 },
    { metric: "citation_accuracy", delta: 0.01 },
  ],
};

function dashboard(over: Partial<EvalDashboard> = {}): EvalDashboard {
  const runs = [summary({ id: "r1", agent_version: 7 }), summary({ id: "r2", agent_version: 6 }), summary({ id: "r3", agent_version: 5 })];
  return {
    owner_kind: "agent",
    owner_id: "a1",
    cases_total: 20,
    range_days: 30,
    current: runs[0]!,
    delta: { recall: 0.04, precision: -0.02, citation_accuracy: 0.01 },
    trend: [],
    recent_runs: runs,
    alert: REGRESSION,
    ...over,
  };
}

function serve(d: EvalDashboard, extra: Record<string, unknown> = {}) {
  return mockFetch({
    "GET /agents/a1": AGENT,
    "GET /agents": [AGENT, { ...AGENT, id: "a2", name: "Performance Reviewer" }],
    "GET /agents/a1/eval-dashboard": d,
    ...extra,
  });
}

function renderPage() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ eval: evalMsgs, evalUi }}>
        <AgentEvalDashboard agentId="a1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("AgentEvalDashboard", () => {
  it("AC-36: banner text, 30 days, Run eval, header", async () => {
    serve(dashboard());
    renderPage();
    expect(await screen.findByText("Precision dipped 2 pts on v7 — recall and citation both up")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Range" }) as HTMLSelectElement).selectedOptions[0]!.text).toBe("30 days");
    expect(screen.getByRole("button", { name: "Run eval" })).toBeTruthy();
    expect(await screen.findByText("Regression harness · 3 runs on the 20-case set")).toBeTruthy();
    expect(screen.getByRole("link", { name: "All agents" }).getAttribute("href")).toBe("/eval");
    expect(await screen.findByRole("heading", { name: "Security Reviewer" })).toBeTruthy();
    expect(screen.getByText("gpt-4.1")).toBeTruthy();
  });

  it("AC-36: no runs in range reads 'No runs in the last 30 days'", async () => {
    serve(dashboard({ current: null, recent_runs: [], alert: null, delta: { recall: null, precision: null, citation_accuracy: null } }));
    renderPage();
    expect(await screen.findByText("No runs in the last 30 days")).toBeTruthy();
  });

  it("dataset_changed is shown as an info banner", async () => {
    serve(dashboard({ alert: { kind: "dataset_changed", agent_version: 7, previous_version: 6, metrics: [] } }));
    renderPage();
    const banner = await screen.findByText("Case set changed since v6 — deltas are not comparable");
    expect(banner.closest("[data-kind]")?.getAttribute("data-kind")).toBe("dataset_changed");
  });

  it("keeps the range in ?days= and honours it", async () => {
    query = "days=90";
    const { calls } = serve(dashboard());
    renderPage();
    await screen.findByText("Regression harness · 3 runs on the 20-case set");
    expect(calls.some((c) => c.path === "/agents/a1/eval-dashboard")).toBe(true);
    const range = screen.getByRole("combobox", { name: "Range" }) as HTMLSelectElement;
    expect(range.selectedOptions[0]!.text).toBe("90 days");
    fireEvent.change(range, { target: { value: "7" } });
    expect(replace).toHaveBeenCalledWith("/eval/a1?days=7");
  });

  it("the agent selector navigates to the other agent's dashboard", async () => {
    serve(dashboard());
    renderPage();
    await screen.findByText("Regression harness · 3 runs on the 20-case set");
    fireEvent.change(screen.getByRole("combobox", { name: "Agent" }), { target: { value: "a2" } });
    expect(push).toHaveBeenCalledWith("/eval/a2?days=30");
  });

  it("Run eval starts a run and shows progress", async () => {
    const { calls } = serve(dashboard(), {
      "POST /agents/a1/eval-runs": summary({ id: "r9", status: "running", cases_done: 2, cases_total: 20 }),
      "GET /eval-runs/r9": {
        ...summary({ id: "r9", status: "running", cases_done: 2, cases_total: 20 }),
        config: { provider: "o", model: "m", system_prompt: "", strategy: "s", agent_version: 1, skills: [] },
        results: [],
      },
    });
    renderPage();
    await screen.findByText("Regression harness · 3 runs on the 20-case set");
    fireEvent.click(screen.getByRole("button", { name: "Run eval" }));
    const btn = await screen.findByRole("button", { name: "Running 2/20" });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(calls.filter((c) => c.method === "POST").length).toBe(1);
  });

  it("Compare needs two selected runs", async () => {
    serve(dashboard());
    renderPage();
    const table = await screen.findByRole("table", { name: "Recent runs" });
    const compare = screen.getByRole("button", { name: "Compare" }) as HTMLButtonElement;
    expect(compare.disabled).toBe(true);
    const boxes = within(table).getAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    await waitFor(() => expect((screen.getByRole("button", { name: "Compare" }) as HTMLButtonElement).disabled).toBe(false));
  });
});

describe("helpers", () => {
  const t = (key: string, v: Record<string, string | number> = {}) =>
    [key, ...Object.entries(v).map(([k, x]) => `${k}=${x}`)].join("|");

  it("parseDays accepts 7/30/90 and falls back to 30", () => {
    expect(parseDays("7")).toBe(7);
    expect(parseDays("90")).toBe(90);
    expect(parseDays("45")).toBe(30);
    expect(parseDays(null)).toBe(30);
  });

  it("alertSentence delegates every phrase to ICU messages", () => {
    expect(alertSentence(REGRESSION, t)).toContain("alert.regression");
    expect(alertSentence({ ...REGRESSION, kind: "dataset_changed" }, t)).toContain("alert.datasetChanged");
  });
});
