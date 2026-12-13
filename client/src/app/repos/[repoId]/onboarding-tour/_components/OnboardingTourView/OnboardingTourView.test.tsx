import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { OnboardingTour, OnboardingTourResponse } from "@devdigest/shared";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import { Providers } from "@/lib/providers";
import { notify } from "@/lib/toast";
import { mockFetch, reply } from "../../../../../../test/render";
import { OnboardingTourView } from "./OnboardingTourView";

vi.mock("next/navigation", () => ({
  usePathname: () => "/repos/r1/onboarding-tour",
  useRouter: () => ({ push: vi.fn() }),
}));

const GET = "GET /repos/r1/onboarding";
const POST = "POST /repos/r1/onboarding/generate";
const repo = { full_name: "acme/payments-api", default_branch: "main" };
const writeText = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  writeText.mockClear();
});

const tour = (over: Partial<OnboardingTour> = {}): OnboardingTour => ({
  repo_id: "r1",
  generated_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
  files_indexed: 12450,
  provider: "openrouter",
  model: "test/model",
  indexed_sha: "c0ffee1",
  architecture_overview: { body: "Payments service.", diagram: null },
  critical_paths: { files: [{ path: "src/server.ts", note: "Bootstrap" }] },
  how_to_run: { steps: ["pnpm install"] },
  guided_reading: { files: [{ path: "src/app.ts", why: "Start here", rank_percentile: 90 }] },
  first_tasks: { tasks: [{ title: "Add a health probe", scope: null, complexity: "medium" }] },
  ...over,
});

const res = (over: Partial<OnboardingTourResponse> = {}): OnboardingTourResponse => ({
  tour: tour(),
  generating: false,
  index_changed: false,
  ...over,
});

/** The app's real providers, so the global mutation toast rule is in play. */
const renderView = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      <Providers>
        <OnboardingTourView repoId="r1" repo={repo} />
      </Providers>
    </NextIntlClientProvider>,
  );

const posts = (calls: { method: string }[]) => calls.filter((c) => c.method === "POST").length;

describe("OnboardingTourView", () => {
  it("empty → Generate sends one request, disables the button, then shows five sections (AC-18)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { calls } = mockFetch({
      "GET /repos": [],
      [GET]: res({ tour: null }),
      [POST]: async () => {
        await gate;
        return res();
      },
    });
    renderView();

    fireEvent.click(await screen.findByRole("button", { name: "Generate onboarding tour" }));
    const pending = await screen.findByRole("button", { name: "Generating…" });
    expect(pending).toBeDisabled();
    fireEvent.click(pending);
    expect(screen.getByText("Generating… this can take up to a minute")).toHaveAttribute("role", "status");

    await act(async () => release());
    expect(await screen.findAllByRole("heading", { level: 2 })).toHaveLength(5);
    expect(posts(calls)).toBe(1);
  });

  it("follows a running generation by reading again after 3 s (AC-19)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reads = 0;
    mockFetch({
      "GET /repos": [],
      [GET]: () => (++reads === 1 ? res({ tour: null, generating: true }) : res()),
    });
    renderView();

    expect(await screen.findByRole("button", { name: "Generating…" })).toBeDisabled();
    expect(reads).toBe(1);

    await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Onboarding for payments-api");
    expect(reads).toBe(2);
  });

  it("shows the header, the sections in order and the table of contents (AC-20)", async () => {
    mockFetch({ "GET /repos": [], [GET]: res() });
    renderView();

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Onboarding for payments-api");
    expect(
      screen.getByText("Generated from index of 12,450 files · last refreshed 2 hours ago"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Architecture overview",
      "Critical paths",
      "How to run locally",
      "Guided reading path",
      "First tasks",
    ]);
    const links = within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "#architecture_overview",
      "#critical_paths",
      "#how_to_run",
      "#guided_reading",
      "#first_tasks",
    ]);
    expect(links[0]).toHaveAttribute("aria-current", "location");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("leaves the file count out when unknown (AC-29)", async () => {
    mockFetch({ "GET /repos": [], [GET]: res({ tour: tour({ files_indexed: null }) }) });
    renderView();
    expect(await screen.findByText("last refreshed 2 hours ago")).toBeInTheDocument();
    expect(screen.queryByText(/Generated from index of/)).not.toBeInTheDocument();
  });

  it("Share link copies the absolute page URL (AC-26)", async () => {
    window.history.pushState({}, "", "/repos/r1/onboarding-tour");
    mockFetch({ "GET /repos": [], [GET]: res() });
    renderView();

    fireEvent.click(await screen.findByRole("button", { name: "Share link" }));
    expect(await screen.findByRole("button", { name: "Link copied" })).toBeInTheDocument();
    expect(writeText.mock.calls).toEqual([[`${window.location.origin}/repos/r1/onboarding-tour`]]);
  });

  it("a failed regeneration shows one banner, keeps the tour and raises no toast (AC-27)", async () => {
    const toast = vi.spyOn(notify, "error");
    let failure = reply(502, { error: { code: "onboarding_generation_failed", message: "failed" } });
    mockFetch({ "GET /repos": [], [GET]: res(), [POST]: () => failure });
    renderView();

    fireEvent.click(await screen.findByRole("button", { name: "Regenerate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't generate the tour. Your previous tour is unchanged. Try again.",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Payments service.")).toBeInTheDocument();

    failure = reply(500, { error: { code: "config_error", message: "no key" } });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    const link = await screen.findByRole("link", { name: "Settings → API Keys" });
    expect(link).toHaveAttribute("href", "/settings/api-keys");
    expect(screen.getByRole("alert")).toHaveTextContent("No API key for the selected model.");
    expect(screen.getByText("Payments service.")).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("disables Regenerate while pending and keeps the old tour", async () => {
    mockFetch({ "GET /repos": [], [GET]: res(), [POST]: () => new Promise(() => {}) });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Regenerate" }));
    expect(await screen.findByRole("button", { name: "Regenerating…" })).toBeDisabled();
    expect(screen.getByText("Payments service.")).toBeInTheDocument();
  });

  it("offers Regenerate under the header when the index changed (AC-36)", async () => {
    const { calls } = mockFetch({
      "GET /repos": [],
      [GET]: res({ index_changed: true }),
      [POST]: res(),
    });
    renderView();

    const hint = await screen.findByRole("note");
    expect(hint).toHaveTextContent("The index changed since this tour was generated.");
    fireEvent.click(within(hint).getByRole("button", { name: "Regenerate" }));
    await vi.waitFor(() => expect(screen.queryByRole("note")).not.toBeInTheDocument());
    expect(posts(calls)).toBe(1);
  });
});
