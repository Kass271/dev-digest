import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { BlastResponse } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";
import { BlastRadiusPanel } from "./BlastRadiusPanel";

let query: { data?: BlastResponse; isLoading?: boolean; isError?: boolean } = {};
vi.mock("@/lib/hooks/blast", () => ({ usePrBlast: () => query }));

beforeEach(() => {
  query = {};
});
afterEach(cleanup);

const FULL: BlastResponse = {
  changed_symbols: [
    { name: "take", file: "src/limiter.ts", kind: "function" },
    { name: "Limiter", file: "src/limiter.ts", kind: "class" },
  ],
  downstream: [
    {
      symbol: "take",
      callers: [
        { name: "handlePay", file: "src/routes/pay.ts", line: 12 },
        { name: "sweep", file: "src/jobs/sweep.ts", line: 40 },
      ],
      endpoints_affected: ["POST /pay"],
      crons_affected: [],
    },
    { symbol: "Limiter", callers: [], endpoints_affected: [], crons_affected: [] },
  ],
  impacted_endpoints: ["POST /pay"],
  degraded: false,
  reason: null,
  summary: "2 changed symbols, 2 callers in 2 files, 1 endpoint.",
};

function renderPanel(repoFullName: string | null = "o/r") {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <BlastRadiusPanel prId="p1" repoFullName={repoFullName} headSha="abc123" />
    </NextIntlClientProvider>,
  );
}

function counter(label: string) {
  return screen.getByText(label).previousElementSibling?.textContent;
}

describe("BlastRadiusPanel", () => {
  it("shows counters, the summary and callers linked to GitHub at the head sha", () => {
    query = { data: FULL };
    renderPanel();
    expect(counter("Changed symbols")).toBe("2");
    expect(counter("Callers")).toBe("2");
    expect(counter("Caller files")).toBe("2");
    expect(counter("Endpoints")).toBe("1");
    expect(screen.getByText(FULL.summary)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "src/routes/pay.ts:12" });
    expect(link).toHaveAttribute("href", "https://github.com/o/r/blob/abc123/src/routes/pay.ts#L12");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/1 changed symbol has no callers: Limiter/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("renders caller locations as plain text until the repo name is known", () => {
    query = { data: FULL };
    renderPanel(null);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("src/routes/pay.ts:12")).toBeInTheDocument();
  });

  it("lists endpoints that no shown symbol carries (incomplete index)", () => {
    query = {
      data: {
        ...FULL,
        downstream: FULL.downstream.map((d) => ({ ...d, endpoints_affected: [] })),
        impacted_endpoints: ["GET /health", "POST /pay"],
        degraded: true,
        reason: "index_partial",
      },
    };
    renderPanel();
    expect(counter("Endpoints")).toBe("2");
    expect(screen.getByText("GET /health, POST /pay")).toBeInTheDocument();
  });

  it("does not repeat endpoints already shown under a symbol", () => {
    query = { data: FULL };
    renderPanel();
    expect(screen.getAllByText(/Affected endpoints/)).toHaveLength(1);
  });

  it("counts a caller reaching two symbols once", () => {
    const c = { name: "h", file: "src/h.ts", line: 3 };
    query = {
      data: {
        ...FULL,
        downstream: [
          { symbol: "f", callers: [c], endpoints_affected: [], crons_affected: [] },
          { symbol: "g", callers: [{ ...c, line: 4 }], endpoints_affected: [], crons_affected: [] },
        ],
        impacted_endpoints: [],
      },
    };
    renderPanel();
    expect(counter("Callers")).toBe("1");
  });

  it("warns when indexing is incomplete, with the reason", () => {
    query = { data: { ...FULL, degraded: true, reason: "no_data" } };
    renderPanel();
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent(/index is incomplete/);
    expect(notice).toHaveTextContent(/not been indexed yet/);
  });

  it("empty caller lists: says no callers reach the changed symbols", () => {
    query = {
      data: {
        ...FULL,
        downstream: FULL.downstream.map((d) => ({ ...d, callers: [], endpoints_affected: [] })),
        impacted_endpoints: [],
        summary: "2 changed symbols, no callers outside their own files.",
      },
    };
    renderPanel();
    expect(counter("Callers")).toBe("0");
    expect(screen.getByText(/No callers outside their own files reach/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("no changed symbols", () => {
    query = {
      data: { ...FULL, changed_symbols: [], downstream: [], impacted_endpoints: [], degraded: true, reason: "no_data", summary: "No changed symbols found." },
    };
    renderPanel();
    expect(screen.getByText(/No changed symbols were found/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("loading and error states", () => {
    query = { isLoading: true };
    const { container } = renderPanel();
    expect(container.querySelector("section")).toBeInTheDocument();
    cleanup();
    query = { isError: true };
    renderPanel();
    expect(screen.getByText("Could not load the blast radius.")).toBeInTheDocument();
  });
});
