/** ReviewRunAccordion — expanded run: severity counters filter that run's findings list. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FindingRecord, ReviewRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteReview: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { ReviewRunAccordion } from "./ReviewRunAccordion";

afterEach(cleanup);

function finding(o: Partial<FindingRecord>): FindingRecord {
  return {
    id: "f", severity: "WARNING", category: "bug", title: "t", file: "src/a.ts", start_line: 1, end_line: 1,
    rationale: "r", suggestion: null, confidence: 0.9, kind: "finding", trifecta_components: null,
    evidence: null, review_id: "rev", accepted_at: null, dismissed_at: null, ...o,
  };
}

function review(id: string, findings: FindingRecord[]): ReviewRecord {
  return {
    id, pr_id: "pr1", agent_id: "a", run_id: `run-${id}`, agent_name: `Agent ${id}`, kind: "review",
    verdict: null, summary: null, score: 70, model: "m", grounding: null,
    created_at: "2026-11-27T10:00:00.000Z", findings,
  };
}

const FINDINGS = [
  finding({ id: "c1", severity: "CRITICAL", title: "Hardcoded secret" }),
  finding({ id: "c2", severity: "CRITICAL", title: "SQL injection" }),
  finding({ id: "w1", severity: "WARNING", title: "N+1 query" }),
  finding({ id: "w2", severity: "WARNING", title: "Dismissed warning", dismissed_at: "2026-11-27T11:00:00.000Z" }),
  finding({ id: "s1", severity: "SUGGESTION", title: "Rename variable" }),
];

function renderRuns(...reviews: ReviewRecord[]) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        {reviews.map((r) => (
          <ReviewRunAccordion key={r.id} review={r} prId="pr1" defaultOpen />
        ))}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const titles = (root: HTMLElement) =>
  ["Hardcoded secret", "SQL injection", "N+1 query", "Dismissed warning", "Rename variable"].filter(
    (t) => within(root).queryByText(t),
  );

describe("ReviewRunAccordion — severity counters", () => {
  it("counts non-dismissed findings per severity", () => {
    renderRuns(review("1", FINDINGS));
    expect(screen.getByRole("button", { name: "2 Critical" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 Warning" })).toBeInTheDocument(); // dismissed one excluded
    expect(screen.getByRole("button", { name: "1 Suggestion" })).toBeInTheDocument();
  });

  it("filters the run's list by the clicked severity and restores it on a second click / Show all", () => {
    const { container } = renderRuns(review("1", FINDINGS));
    expect(titles(container)).toHaveLength(5);

    const crit = screen.getByRole("button", { name: "2 Critical" });
    fireEvent.click(crit);
    expect(crit).toHaveAttribute("aria-pressed", "true");
    expect(titles(container)).toEqual(["Hardcoded secret", "SQL injection"]);

    fireEvent.click(crit);
    expect(crit).toHaveAttribute("aria-pressed", "false");
    expect(titles(container)).toHaveLength(5);

    fireEvent.click(screen.getByRole("button", { name: "1 Warning" }));
    expect(titles(container)).toEqual(["N+1 query"]); // dismissed warning hidden, matching the counter
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(titles(container)).toHaveLength(5);
  });

  it("keeps the filter per run card", () => {
    renderRuns(
      review("1", [finding({ id: "a1", severity: "CRITICAL", title: "Run1 crit" }), finding({ id: "a2", title: "Run1 warn" })]),
      review("2", [finding({ id: "b1", severity: "CRITICAL", title: "Run2 crit" }), finding({ id: "b2", title: "Run2 warn" })]),
    );
    const [firstCrit] = screen.getAllByRole("button", { name: "1 Critical" });
    fireEvent.click(firstCrit!);
    expect(screen.queryByText("Run1 warn")).not.toBeInTheDocument();
    expect(screen.getByText("Run2 warn")).toBeInTheDocument();
  });
});
