import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrBrief as Brief, PrBriefResponse, ReviewRecord } from "@devdigest/shared";
import briefMessages from "../../../../../../../../messages/en/brief.json";
import prReviewMessages from "../../../../../../../../messages/en/prReview.json";
import { ApiError, generateBrief, getBrief } from "@/lib/api";
import { Providers } from "@/lib/providers";
import { notify } from "@/lib/toast";
import { PrBrief } from "./PrBrief";

// The real hooks and QueryClient (with its global toast handlers) run; only I/O is mocked.
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getBrief: vi.fn(),
  generateBrief: vi.fn(),
}));
vi.mock("@/lib/repo-context", () => ({
  RepoProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../IntentPanel", () => ({ IntentPanel: () => <div data-testid="intent-panel" /> }));
vi.mock("../BlastRadiusPanel", () => ({ BlastRadiusPanel: () => <div data-testid="blast-panel" /> }));

const brief: Brief = {
  intent: null,
  blast: null,
  risks: {
    risks: [
      {
        kind: "security",
        title: "Auth surface touched",
        explanation: "e",
        severity: "high",
        file_refs: ["src/middleware/ratelimit.ts:24-30"],
      },
    ],
  },
  history: { history: [] },
  summary: "Adds a Redis rate limiter.",
  review_focus: [{ file: "src/config.ts", line: 12, reason: "live key" }],
  head_sha: "abc123",
  generated_at: "2026-12-14T00:00:00Z",
  provider: "openai",
  model: "gpt-4.1",
  tokens_in: null,
  tokens_out: null,
  cost_usd: null,
  missing_inputs: [],
  inputs: {
    input_tokens: 10,
    files_total: 1,
    files_stored: 1,
    files_listed: 1,
    linked_issue: null,
    specs: [],
    dropped: { risks: 0, review_focus: 0, file_refs: 0 },
  },
};

const response = (over: Partial<PrBriefResponse> = {}): PrBriefResponse => ({
  brief: null,
  stale: false,
  generating: false,
  ...over,
});

const get = vi.mocked(getBrief);
const post = vi.mocked(generateBrief);
let toast: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  get.mockReset();
  post.mockReset();
  toast = vi.fn();
  vi.spyOn(notify, "error").mockImplementation(toast);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Let pending promises and timers run. */
const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function renderBrief({ reviews, onNavigate = vi.fn(), diffPaths = ["src/config.ts"] }: {
  reviews?: ReviewRecord[];
  onNavigate?: (file: string, line?: number) => void;
  diffPaths?: string[];
} = {}) {
  const view = render(
    <NextIntlClientProvider locale="en" messages={{ brief: briefMessages, prReview: prReviewMessages }}>
      <Providers>
        <PrBrief
          prId="p1"
          repoId="r1"
          number={482}
          diffPaths={diffPaths}
          reviews={reviews}
          onNavigate={onNavigate}
          repoFullName="o/r"
          headSha="abc123"
        />
      </Providers>
    </NextIntlClientProvider>,
  );
  await tick();
  return view;
}

const click = async (role: "button" | "link", name: string | RegExp) => {
  fireEvent.click(screen.getByRole(role, { name }));
  await tick();
};
const region = () => screen.getByRole("region", { name: "PR Brief" });

describe("PrBrief", () => {
  it("shows the empty state with the live panels and generates nothing (AC-30, AC-47)", async () => {
    get.mockResolvedValue(response());
    await renderBrief();
    expect(screen.getByText("PR Brief")).toBeInTheDocument();
    expect(screen.getByText("No brief yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate brief" })).toBeEnabled();
    expect(screen.getByTestId("intent-panel")).toBeInTheDocument();
    expect(screen.getByTestId("blast-panel")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("generates once, shows the generating state, then the brief (AC-31, AC-45)", async () => {
    get.mockResolvedValue(response());
    let finish!: (r: PrBriefResponse) => void;
    post.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderBrief();
    await click("button", "Generate brief");

    expect(post).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Generating…" })).toBeDisabled();
    expect(screen.getByTestId("brief-skeleton")).toBeInTheDocument();
    expect(region()).toHaveAttribute("aria-busy", "true");

    finish(response({ brief }));
    await tick();
    expect(region()).toHaveAttribute("aria-busy", "false");
    expect(screen.queryByTestId("brief-skeleton")).not.toBeInTheDocument();
    expect(screen.getByText("Adds a Redis rate limiter.")).toBeInTheDocument();
    expect(screen.getByText("Auth surface touched")).toBeInTheDocument();
    expect(screen.getByText("src/middleware/ratelimit.ts:24-30")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveTextContent("src/config.ts:12— live key");
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("shows a stored brief on load without generating, panels inside it (AC-32, AC-34)", async () => {
    get.mockResolvedValue(response({ brief: { ...brief, missing_inputs: ["intent", "blast"] } }));
    await renderBrief();
    expect(screen.getByText("Adds a Redis rate limiter.")).toBeInTheDocument();
    expect(screen.getAllByTestId("intent-panel")).toHaveLength(1);
    expect(screen.getAllByTestId("blast-panel")).toHaveLength(1);
    expect(screen.getByText("Generated without: Intent, Blast radius.")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("shows the latest review's verdict around the summary (AC-41)", async () => {
    get.mockResolvedValue(response({ brief }));
    const findings = Array.from({ length: 6 }, (_, i) => ({ severity: i < 2 ? "CRITICAL" : "WARNING" }));
    await renderBrief({
      reviews: [{ kind: "review", verdict: "request_changes", score: 61, findings } as unknown as ReviewRecord],
    });
    expect(screen.getByText("Request changes")).toBeInTheDocument();
    expect(screen.getByText(/6 findings · 2 blockers/)).toBeInTheDocument();
    expect(screen.getByText("61")).toBeInTheDocument();
    expect(screen.getByText("Adds a Redis rate limiter.")).toBeInTheDocument();
  });

  it("keeps the previous brief and shows the error inline when regeneration fails (AC-35)", async () => {
    get.mockResolvedValue(response({ brief: { ...brief, summary: "old" } }));
    post.mockRejectedValue(new ApiError("bad gateway", 502, "brief_generation_failed"));
    await renderBrief();
    await click("button", "Regenerate brief");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't generate the brief. Your previous brief is unchanged. Try again.",
    );
    expect(screen.getByText("old")).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("shows the missing-key message with a Settings link and no toast (AC-48)", async () => {
    get.mockResolvedValue(response());
    post.mockRejectedValue(new ApiError("no key", 500, "config_error"));
    await renderBrief();
    await click("button", "Generate brief");
    expect(screen.getByRole("alert")).toHaveTextContent("No API key for the Risk Brief model.");
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings/models");
    expect(toast).not.toHaveBeenCalled();
  });

  it("shows a failed load inline only, and Retry reads again (FR-041)", async () => {
    get.mockRejectedValue(new ApiError("boom", 500));
    await renderBrief();
    await tick(2000); // the client retries once
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the brief.");
    expect(screen.getByTestId("intent-panel")).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();

    get.mockResolvedValue(response({ brief }));
    await click("button", "Retry");
    expect(screen.getByText("Adds a Redis rate limiter.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("follows a running generation by polling every 2,000 ms (AC-36)", async () => {
    get.mockResolvedValueOnce(response({ generating: true })).mockResolvedValue(response({ brief }));
    await renderBrief();
    expect(screen.getByRole("button", { name: "Generating…" })).toBeDisabled();
    await tick(1900);
    expect(get).toHaveBeenCalledTimes(1);
    await tick(200);
    expect(get).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Adds a Redis rate limiter.")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("shows the stale hint and regenerates from it once (AC-40)", async () => {
    get.mockResolvedValue(response({ brief, stale: true }));
    post.mockResolvedValue(response({ brief }));
    await renderBrief();
    expect(screen.getByText("This PR has new commits since the brief was generated.")).toBeInTheDocument();
    await click("button", "Regenerate");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("opens a diff file, and only reports a file outside the diff for 2,600 ms (AC-37, AC-44)", async () => {
    get.mockResolvedValue(
      response({
        brief: { ...brief, review_focus: [...brief.review_focus, { file: "src/server.ts", line: 88, reason: "caller" }] },
      }),
    );
    const onNavigate = vi.fn();
    await renderBrief({ onNavigate });
    await click("link", "Open src/config.ts:12 in Files changed");
    expect(onNavigate).toHaveBeenCalledWith("src/config.ts", 12);

    await click("link", "Open src/server.ts:88 in Files changed");
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(screen.getByText("File not in this PR's diff").closest('[role="status"]')).not.toBeNull();
    await tick(2500);
    expect(screen.getByText("File not in this PR's diff")).toBeInTheDocument();
    await tick(200);
    expect(screen.queryByText("File not in this PR's diff")).not.toBeInTheDocument();
  });

  it("says so when the brief has no risks and no focus items (AC-46)", async () => {
    get.mockResolvedValue(response({ brief: { ...brief, risks: { risks: [] }, review_focus: [] } }));
    await renderBrief();
    expect(screen.getByText("No notable risks flagged.")).toBeInTheDocument();
    expect(screen.getByText("No review focus items.")).toBeInTheDocument();
  });
});
