import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClientProvider } from "@tanstack/react-query";
import type { Agent, EvalCaseListItem, EvalDashboard, EvalRunSummary } from "@devdigest/shared";
import evalMsgs from "../../../../../../../../messages/en/eval.json";
import evalUi from "../../../../../../../../messages/en/evalUi.json";
import evalCase from "../../../../../../../../messages/en/evalCase.json";
import { makeQueryClient, mockFetch } from "../../../../../../../test/render";
import { summary } from "../../../../../../../components/eval/test-utils";
import { EvalsTab } from "./EvalsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const AGENT = { id: "ag1", name: "Security Reviewer" } as Agent;

function renderTab() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ eval: evalMsgs, evalUi, evalCase }}>
        <EvalsTab agent={AGENT} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const exp = (over: Record<string, unknown> = {}) => ({
  kind: "must_find" as const,
  file: "src/a.ts",
  start_line: 1,
  severity: "CRITICAL" as const,
  category: "security" as const,
  ...over,
});

function item(over: Partial<EvalCaseListItem>): EvalCaseListItem {
  return {
    id: "c1",
    owner_kind: "agent",
    owner_id: "ag1",
    name: "case",
    input_diff: "d",
    input_meta: null,
    expected_output: [exp()],
    notes: null,
    source_finding_id: null,
    status: "passed",
    got: 1,
    last_ran_at: null,
    last_duration_ms: null,
    last_cost_usd: null,
    ...over,
  };
}

const CASES: EvalCaseListItem[] = [
  item({ id: "c1", name: "stripe-key-leak" }),
  item({ id: "c2", name: "ssrf-webhook" }),
  item({ id: "c3", name: "missing-retry-after", status: "failed", got: 0, expected_output: [exp({ severity: "WARNING", category: "bug" })] }),
  item({ id: "c4", name: "clean-refactor-no-flags", expected_output: [], got: 0 }),
  item({ id: "c5", name: "service-role-in-client", status: "never_run", got: null }),
];

function dashboard(over: Partial<EvalDashboard> = {}): EvalDashboard {
  const run = summary({ recall: 0.82, precision: 0.91, citation_accuracy: 0.95, invalid_citations: 1, cases_passed: 3, cases_total: 5 });
  return {
    owner_kind: "agent",
    owner_id: "ag1",
    cases_total: 5,
    range_days: 30,
    current: run,
    delta: { recall: 0.04, precision: -0.02, citation_accuracy: 0.01 },
    trend: [],
    recent_runs: [run],
    alert: null,
    ...over,
  };
}

describe("EvalsTab", () => {
  it("AC-26: metrics, deltas, case rows, chips and dashboard link", async () => {
    mockFetch({ "GET /agents/ag1/eval-cases": CASES, "GET /agents/ag1/eval-dashboard": dashboard() });
    renderTab();
    expect(await screen.findByText("3 / 5 passing")).toBeTruthy();
    await waitFor(() => expect(within(screen.getByTestId("metric-card-recall")).getByText("82%")).toBeTruthy());
    expect(within(screen.getByTestId("metric-card-recall")).getByText("82%")).toBeTruthy();
    expect(screen.getByText("▲4pt")).toBeTruthy();
    expect(screen.getByText("▼2pt")).toBeTruthy();
    expect(screen.getByText("▲1pt")).toBeTruthy();
    expect(screen.getAllByText("3/5").length).toBeGreaterThan(0);
    expect(screen.getAllByText("expected 1 finding, got 1").length).toBe(2);
    expect(screen.getByText("expected 1 finding, got 0")).toBeTruthy();
    expect(screen.getByText("expected 0 findings, got 0")).toBeTruthy();
    expect(screen.getByText("never run")).toBeTruthy();
    expect(screen.getByText("empty []")).toBeTruthy();
    expect(screen.getAllByText("CRITICAL · security").length).toBe(3);
    expect(screen.getByText("WARNING · bug")).toBeTruthy();
    expect(screen.getByRole("table", { name: "Recent runs" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "View full dashboard →" }).getAttribute("href")).toBe("/eval/ag1");
  });

  it("AC-26: null deltas hide the arrows", async () => {
    const d = dashboard({ delta: { recall: null, precision: null, citation_accuracy: null } });
    mockFetch({ "GET /agents/ag1/eval-cases": CASES, "GET /agents/ag1/eval-dashboard": d });
    renderTab();
    await waitFor(() => expect(within(screen.getByTestId("metric-card-recall")).getByText("82%")).toBeTruthy());
    expect(screen.queryByText(/[▲▼]/)).toBeNull();
  });

  it("EC-7: no cases shows the empty state and disables Run all evals", async () => {
    mockFetch({
      "GET /agents/ag1/eval-cases": [],
      "GET /agents/ag1/eval-dashboard": dashboard({ current: null, recent_runs: [], cases_total: 0 }),
    });
    renderTab();
    expect(await screen.findByText("No eval cases yet. Turn a finding into an eval case or create one.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Run all evals" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("AC-27: Run all evals shows Running k/N, then refetches when completed", async () => {
    let state: "running" | "completed" = "running";
    let caseFetches = 0;
    const running: EvalRunSummary = summary({ id: "r9", status: "running", cases_done: 3, cases_total: 8 });
    const { calls } = mockFetch({
      "GET /agents/ag1/eval-cases": () => {
        caseFetches++;
        return CASES;
      },
      "GET /agents/ag1/eval-dashboard": dashboard(),
      "POST /agents/ag1/eval-runs": running,
      "GET /eval-runs/r9": () => ({
        ...summary({ id: "r9", ...(state === "running" ? { status: "running", cases_done: 3, cases_total: 8 } : {}) }),
        config: { provider: "o", model: "m", system_prompt: "", strategy: "s", agent_version: 1, skills: [] },
        results: [],
      }),
    });
    renderTab();
    await screen.findByText("3 / 5 passing");
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    const btn = await screen.findByRole("button", { name: "Running 3/8" });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(calls.filter((c) => c.method === "POST").length).toBe(1);
    const before = caseFetches;
    state = "completed";
    await waitFor(() => expect(caseFetches).toBeGreaterThan(before), { timeout: 5000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run all evals" })).toBeTruthy());
  }, 10000);

  it("AC-29: Delete asks for confirmation and sends one request", async () => {
    let list = CASES;
    const { calls } = mockFetch({
      "GET /agents/ag1/eval-cases": () => list,
      "GET /agents/ag1/eval-dashboard": dashboard(),
      "DELETE /eval-cases/c1": () => {
        list = CASES.slice(1);
        return { ok: true };
      },
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderTab();
    await screen.findByText("stripe-key-leak");
    const del = screen.getByRole("button", { name: "Delete case stripe-key-leak" });
    fireEvent.click(del);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    fireEvent.click(del);
    expect(confirm).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByText("stripe-key-leak")).toBeNull());
    expect(calls.filter((c) => c.method === "DELETE").length).toBe(1);
  });

  it("AC-46: an unknown run cost shows an em dash in the history", async () => {
    const run = summary({ cost_usd: null });
    mockFetch({ "GET /agents/ag1/eval-cases": CASES, "GET /agents/ag1/eval-dashboard": dashboard({ recent_runs: [run] }) });
    renderTab();
    const table = await screen.findByRole("table", { name: "Recent runs" });
    const cells = within(table).getAllByRole("cell");
    expect(cells.some((c) => c.textContent === "—" || c.querySelector("[aria-label]")?.textContent === "—")).toBe(true);
  });

  it("New eval case opens the editor; Run case has an accessible name", async () => {
    mockFetch({ "GET /agents/ag1/eval-cases": CASES, "GET /agents/ag1/eval-dashboard": dashboard() });
    renderTab();
    await screen.findByText("stripe-key-leak");
    expect(screen.getByRole("button", { name: "Run case ssrf-webhook" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit case ssrf-webhook" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New eval case" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
});
