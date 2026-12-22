import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClientProvider } from "@tanstack/react-query";
import type { EvalOverview } from "@devdigest/shared";
import { NAV } from "@devdigest/ui";
import evalMsgs from "../../../../../messages/en/eval.json";
import evalUi from "../../../../../messages/en/evalUi.json";
import { makeQueryClient, mockFetch, reply } from "../../../../test/render";
import { summary } from "../../../../components/eval/test-utils";
import { activeKeyFor } from "../../../../components/app-shell/helpers";
import { EvalOverviewView } from "./EvalOverviewView";

vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderView() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ eval: evalMsgs, evalUi }}>
        <EvalOverviewView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const startedAt = new Date(2026, 4, 29, 9, 14).toISOString();

function overview(runCount = 25): EvalOverview {
  const latest = summary({ id: "r-latest", agent_version: 7, started_at: startedAt, cases_passed: 17, cases_total: 20, recall: 0.82 });
  return {
    agents: [
      { agent_id: "a1", name: "Security Reviewer", model: "gpt-4.1", enabled: true, cases_total: 20, latest, sparkline: [0.7, 0.8, 0.82] },
      { agent_id: "a2", name: "Performance Reviewer", model: "gpt-4o", enabled: true, cases_total: 3, latest: null, sparkline: [] },
    ],
    recent_runs: Array.from({ length: runCount }, (_, i) =>
      summary({ id: `r${i}`, agent_name: "Security Reviewer", agent_version: i + 1, started_at: startedAt }),
    ),
  };
}

describe("EvalOverviewView", () => {
  it("AC-32: agent cards, last run line, 20 recent-run rows", async () => {
    mockFetch({ "GET /evals/overview": overview() });
    renderView();
    expect(await screen.findByText("Last run v7 · 2026-05-29 09:14 · 17/20 pass")).toBeTruthy();
    const card = screen.getByRole("link", { name: "Open eval dashboard for Security Reviewer" });
    expect(card.getAttribute("href")).toBe("/eval/a1");
    expect(within(card).getByText("82%")).toBeTruthy();
    expect(within(card).getByText("gpt-4.1")).toBeTruthy();
    expect(screen.getByText("No runs yet")).toBeTruthy();
    const table = screen.getByRole("table", { name: "Recent eval runs, all agents" });
    expect(within(table).getAllByRole("row").length).toBe(21); // header + 20
  });

  it("AC-32: the sidebar has Eval Dashboard after Conventions, active on /eval", () => {
    const lab = NAV.find((g) => g.section === "SKILLS LAB")!;
    const keys = lab.items.map((i) => i.key);
    expect(keys.indexOf("eval")).toBe(keys.indexOf("conventions") + 1);
    const item = lab.items.find((i) => i.key === "eval")!;
    expect(item.label).toBe("Eval Dashboard");
    expect(item.href).toBe("/eval");
    expect(activeKeyFor("/eval")).toBe("eval");
    expect(activeKeyFor("/eval/a1")).toBe("eval");
  });

  it("AC-33: empty state", async () => {
    mockFetch({ "GET /evals/overview": { agents: [], recent_runs: [] } });
    renderView();
    expect(await screen.findByText("No eval cases yet — open an agent's Evals tab to add one")).toBeTruthy();
  });

  it("shows an inline error with Retry", async () => {
    mockFetch({ "GET /evals/overview": reply(500, { error: { code: "internal", message: "x" } }) });
    renderView();
    expect(await screen.findByText("Could not load the eval overview.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("Run all agents reports started and skipped counts", async () => {
    const { calls } = mockFetch({
      "GET /evals/overview": overview(2),
      "POST /evals/run-all": {
        started: [summary({ id: "n1" })],
        skipped: [{ agent_id: "a2", name: "Performance Reviewer", reason: "no_eval_cases" }],
      },
    });
    renderView();
    await screen.findByText("Last run v7 · 2026-05-29 09:14 · 17/20 pass");
    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    expect(await screen.findByText("Started 1 run · skipped 1")).toBeTruthy();
    expect(screen.getByText("Performance Reviewer: no eval cases")).toBeTruthy();
    await waitFor(() => expect(calls.filter((c) => c.method === "POST").length).toBe(1));
  });

  it("shows run status when a recent run is not completed", async () => {
    const o = overview(0);
    o.recent_runs = [summary({ id: "x", status: "running", cases_done: 3, cases_total: 8 }), summary({ id: "y", status: "failed" })];
    mockFetch({ "GET /evals/overview": o });
    renderView();
    expect(await screen.findByText("Running 3/8")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
  });
});
