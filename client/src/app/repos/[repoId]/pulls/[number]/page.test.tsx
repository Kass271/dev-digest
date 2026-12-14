import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PRDetailPage from "./page";

const nav = vi.hoisted(() => ({ query: "", push: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ repoId: "r1", number: "482" }),
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
}));
vi.mock("../../../../../lib/hooks", () => ({
  usePulls: () => ({ data: [{ id: "p1", number: 482 }] }),
  usePullDetail: () => ({
    data: { number: 482, files: [{ path: "src/a b.ts" }], files_count: 1, commits: [], status: "open", head_sha: "abc" },
  }),
}));
vi.mock("../../../../../lib/hooks/reviews", () => ({
  usePrReviews: () => ({ data: [] }),
  useCancelRun: () => ({}),
  usePrActiveRuns: () => ({ data: [] }),
  usePrRuns: () => ({ data: [] }),
  useDeleteRun: () => ({}),
}));
vi.mock("../../../../../lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: null }),
  useRepoNotFound: () => false,
}));
vi.mock("../../../../../components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("./_components/PrDetailHeader", () => ({
  PrDetailHeader: ({ onSetTab }: { onSetTab: (t: string) => void }) => (
    <button onClick={() => onSetTab("overview")}>to overview</button>
  ),
}));
vi.mock("./_components/OverviewTab", () => ({
  OverviewTab: ({ diffPaths, onNavigate }: { diffPaths: string[]; onNavigate: (f: string, l?: number) => void }) => (
    <button onClick={() => onNavigate(diffPaths[0]!, 12)}>focus item</button>
  ),
}));
vi.mock("./_components/DiffTab", () => ({
  DiffTab: ({ target }: { target?: unknown }) => <div data-testid="diff-tab">{JSON.stringify(target ?? null)}</div>,
}));
vi.mock("./_components/FindingsTab", () => ({ FindingsTab: () => null }));
vi.mock("./_components/RunTraceDrawer", () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  nav.query = "";
  vi.clearAllMocks();
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PRDetailPage />
    </QueryClientProvider>,
  );

describe("PR detail page navigation", () => {
  it("pushes the deep link of a brief target without the router's own scrolling (AC-37)", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "focus item" }));
    expect(nav.push).toHaveBeenCalledWith("/repos/r1/pulls/482?tab=diff&file=src%2Fa%20b.ts&line=12", {
      scroll: false,
    });
  });

  it("passes the file and line of the URL to Files changed", () => {
    nav.query = "tab=diff&file=src%2Fa%20b.ts&line=12";
    renderPage();
    expect(screen.getByTestId("diff-tab")).toHaveTextContent('{"path":"src/a b.ts","line":12}');
  });

  it("ignores a malformed line", () => {
    nav.query = "tab=diff&file=a.ts&line=abc";
    renderPage();
    expect(screen.getByTestId("diff-tab")).toHaveTextContent(/^\{"path":"a.ts"\}$/);
  });

  it("drops the target on a manual tab switch", () => {
    nav.query = "tab=diff&file=a.ts&line=3";
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "to overview" }));
    expect(nav.replace).toHaveBeenCalledWith("/repos/r1/pulls/482?tab=overview");
  });
});
