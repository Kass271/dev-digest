import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrReviewComment, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import { DiffTab } from "./DiffTab";

const mutate = vi.fn();
let smart: { data?: SmartDiff; isLoading?: boolean; isError?: boolean } = {};
let reviews: ReviewRecord[] = [];
let comments: PrReviewComment[] = [];

vi.mock("@/lib/hooks/reviews", () => ({
  usePrComments: () => ({ data: comments }),
  useCreatePrComment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  usePrReviews: () => ({ data: reviews }),
  useFindingAction: () => ({ isPending: false, mutate }),
}));
vi.mock("@/lib/hooks/smart-diff", () => ({ useSmartDiff: () => smart }));

afterEach(cleanup);
beforeEach(() => {
  mutate.mockReset();
  smart = {};
  reviews = [];
  comments = [];
});

const PATCH = "@@ -1,1 +1,3 @@\n ctx\n+line two\n+line three";
const mk = (path: string) => ({ path, additions: 2, deletions: 0, patch: PATCH }) as unknown as PrFile;
const PATHS = ["pnpm-lock.yaml", "package.json", "src/a.test.ts", "src/index.ts", "src/a.ts"];
const FILES = PATHS.map(mk);

const sf = (path: string) => ({ path, additions: 2, deletions: 0, finding_lines: [] });
const SMART = (too_big = false): SmartDiff => ({
  groups: [
    { role: "core", files: [sf("src/a.ts")] },
    { role: "wiring", files: [sf("src/index.ts")] },
    { role: "tests", files: [sf("src/a.test.ts")] },
    { role: "config", files: [sf("package.json")] },
    { role: "boilerplate", files: [sf("pnpm-lock.yaml")] },
  ],
  split_suggestion: too_big
    ? { too_big, total_lines: 612, proposed_splits: [{ name: "src", files: ["src/a.ts"] }, { name: "root", files: ["package.json"] }] }
    : { too_big, total_lines: 8, proposed_splits: [] },
});

const finding = (over: Partial<FindingRecord>): FindingRecord => ({
  id: "f1", severity: "CRITICAL", category: "security", title: "Hardcoded key", file: "src/a.ts",
  start_line: 2, end_line: 3, rationale: "bad", suggestion: null, confidence: 0.9, kind: "finding",
  trifecta_components: null, evidence: null, review_id: "r1", accepted_at: null, dismissed_at: null, ...over,
});
const review = (id: string, kind: "review" | "summary", findings: FindingRecord[]): ReviewRecord =>
  ({ id, pr_id: "p1", agent_id: null, run_id: null, kind, verdict: null, summary: null, score: null, model: null, created_at: "", findings }) as ReviewRecord;

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
      <DiffTab prId="p1" filesCount={FILES.length} files={FILES} canComment repoFullName="o/r" headSha="abc" />
    </NextIntlClientProvider>,
  );
}

describe("DiffTab", () => {
  it("shows role headers in role order with counts", () => {
    smart = { data: SMART() };
    renderTab();
    for (const l of ["Core logic", "Wiring", "Tests", "Config", "Boilerplate"]) {
      expect(screen.getByText(l)).toBeInTheDocument();
    }
    expect(screen.getAllByText("1 files")).toHaveLength(5);
    const order = screen.getAllByText(/^(Core logic|Wiring|Tests|Config|Boilerplate)$/).map((e) => e.textContent);
    expect(order).toEqual(["Core logic", "Wiring", "Tests", "Config", "Boilerplate"]);
  });

  it("Original order drops headers and keeps pr.files order; Smart order restores", () => {
    smart = { data: SMART() };
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.queryByText("Core logic")).toBeNull();
    const paths = screen.getAllByText(/^(src\/|package|pnpm)/).map((e) => e.textContent);
    expect(paths).toEqual(PATHS);
    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(screen.getByText("Core logic")).toBeInTheDocument();
  });

  it("shows the split banner only when too_big", () => {
    smart = { data: SMART(false) };
    renderTab();
    expect(screen.queryByText(/This PR is large/)).toBeNull();
    cleanup();
    smart = { data: SMART(true) };
    renderTab();
    expect(screen.getByText("This PR is large (612 changed lines)")).toBeInTheDocument();
  });

  it("renders only the latest review's findings inline, with a bar", () => {
    smart = { data: SMART() };
    reviews = [
      review("r2", "review", [finding({ id: "new", title: "Latest finding" })]),
      review("r1", "review", [finding({ id: "old", title: "Older finding", review_id: "r1" })]),
    ];
    renderTab();
    expect(screen.getByText("Latest finding")).toBeInTheDocument();
    expect(screen.queryByText("Older finding")).toBeNull();
    expect(screen.getAllByTestId("diff-line-bar").length).toBeGreaterThan(0);
  });

  it("Accept / Dismiss call useFindingAction.mutate", () => {
    smart = { data: SMART() };
    reviews = [review("r2", "review", [finding({ id: "fx" })])];
    renderTab();
    fireEvent.click(screen.getByText("Accept"));
    expect(mutate).toHaveBeenCalledWith({ findingId: "fx", action: "accept", prId: "p1" });
    fireEvent.click(screen.getByText("Dismiss"));
    expect(mutate).toHaveBeenCalledWith({ findingId: "fx", action: "dismiss", prId: "p1" });
  });

  it("Show comments still reveals a GitHub comment body", () => {
    smart = { data: SMART() };
    comments = [
      { id: 1, path: "src/a.ts", line: 2, side: "RIGHT", body: "GitHub says hi", user: "u", created_at: "2026-01-01T00:00:00Z" } as unknown as PrReviewComment,
    ];
    renderTab();
    expect(screen.queryByText("GitHub says hi")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Show comments \(1\)/ }));
    expect(screen.getByText("GitHub says hi")).toBeInTheDocument();
  });

  it("falls back to a flat list when smart-diff errors", () => {
    smart = { isError: true };
    renderTab();
    expect(screen.queryByText("Core logic")).toBeNull();
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();
    // The toggle must not claim "Smart order" while the flat list is shown.
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "false");
  });
});
