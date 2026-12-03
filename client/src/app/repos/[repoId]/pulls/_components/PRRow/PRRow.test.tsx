/** PRRow — Cost column (total of all successful runs; click opens the breakdown, not the PR) + Findings column. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrMeta } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/prReview.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/hooks/reviews", () => ({ usePrRuns: () => ({ data: [], isLoading: false, isError: false }) }));

import { PRRow } from "./PRRow";

afterEach(() => {
  cleanup();
  push.mockClear();
});

const PR = {
  id: "pr-1", number: 482, title: "Add rate limiter", author: "marisa", branch: "b", base: "main",
  head_sha: "x", additions: 10, deletions: 2, files_count: 1, status: "reviewed", score: 61,
  updated_at: "2026-11-27T10:00:00.000Z",
} as PrMeta;

function renderRow(pr: PrMeta) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <PRRow pr={pr} repoId="repo-1" />
    </NextIntlClientProvider>,
  );
}

describe("PRRow — Cost column", () => {
  it("shows the total cost of all reviews; clicking it opens the breakdown without navigating", () => {
    renderRow({ ...PR, cost_usd: 0.014 });
    const cost = screen.getByRole("button", { name: "Total cost of all reviews: $0.014" });
    expect(cost).toHaveAttribute("title", "Total cost of all reviews");
    fireEvent.click(cost);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Cost · #482")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();

    // close the breakdown; clicking the row itself still opens the PR
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Add rate limiter"));
    expect(push).toHaveBeenCalledWith("/repos/repo-1/pulls/482");
  });

  it("shows a non-clickable em-dash for a PR with no runs", () => {
    renderRow({ ...PR, cost_usd: null, cost_unknown_runs: 0 });
    expect(screen.queryByRole("button", { name: /total cost/i })).not.toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("keeps the breakdown reachable when every successful run has an unknown cost", () => {
    renderRow({ ...PR, cost_usd: null, cost_unknown_runs: 2 });
    const dash = screen.getByRole("button", { name: "Total cost of all reviews (+2 runs with unknown cost)" });
    expect(dash).toHaveTextContent("—");
    fireEvent.click(dash);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("mentions successful runs with an unknown cost in the title", () => {
    renderRow({ ...PR, cost_usd: 0.02, cost_unknown_runs: 2 });
    const cost = screen.getByRole("button", { name: /\$0\.020/ });
    expect(cost).toHaveAttribute("title", "Total cost of all reviews (+2 runs with unknown cost)");
  });
});

describe("PRRow — Findings column", () => {
  it("shows latest-review counts; hovering them does not navigate", () => {
    renderRow({
      ...PR,
      findings: { CRITICAL: 2, WARNING: 0, SUGGESTION: 1 },
      latest_findings: [{ severity: "CRITICAL", title: "Hardcoded secret", file: "a.ts", start_line: 3 }],
    });
    const trigger = screen.getByRole("button", { name: /findings of the latest review: 2 critical, 1 suggestion/i });
    fireEvent.mouseEnter(trigger);
    expect(screen.getByRole("tooltip")).toHaveTextContent("3 findings in this run");
    fireEvent.click(trigger);
    expect(push).not.toHaveBeenCalled();
  });
});
