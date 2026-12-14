import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within, act, waitFor } from "@testing-library/react";
import type { ProjectDocument } from "@devdigest/shared";
import { renderWithProviders, mockFetch, reply } from "../../../../../../test/render";
import { RepoProvider } from "../../../../../../lib/repo-context";
import ProjectContextPage from "../../page";
import { ProjectContextView } from "./ProjectContextView";

vi.mock("next/navigation", () => ({
  usePathname: () => "/repos/r1/context",
  useParams: () => ({ repoId: "r1" }),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ crumb, children }: { crumb: { label: string }[]; children: React.ReactNode }) => (
    <div>
      <nav>{crumb.map((c) => c.label).join(" / ")}</nav>
      {children}
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const doc = (path: string, chars: number | null = 400, used = 0): ProjectDocument => ({
  path,
  chars,
  source: "docs",
  used_by_agents: used,
});

const DOCS = "GET /repos/r1/context/documents";
const CONTENT = "GET /repos/r1/context/documents/content";
const STATE = "GET /repos/r1/index-state";
const RESYNC = "POST /repos/r1/resync";

function setup({
  documents = [doc("docs/a.md", 4001, 1), doc("docs/b.md", 2000)],
  truncated = false,
  routes = {} as Record<string, unknown>,
  ui = <ProjectContextView repoId="r1" repoName="acme/api" /> as React.ReactElement,
} = {}) {
  const index = { updatedAt: new Date(Date.now() - 5 * 60_000).toISOString() };
  const fetch = mockFetch({
    "GET /repos": [{ id: "r1", full_name: "acme/api" }],
    [DOCS]: { commit_sha: "abc1234def", truncated, documents },
    [CONTENT]: { path: "docs/a.md", commit_sha: "abc1234def", chars: 4001, text: "Body text" },
    [STATE]: () => ({ updatedAt: index.updatedAt }),
    [RESYNC]: reply(202, { status: "accepted" }),
    ...routes,
  });
  renderWithProviders(ui);
  const count = (method: string, path: string) =>
    fetch.calls.filter((c) => c.method === method && c.path === path).length;
  return {
    ...fetch,
    index,
    listings: () => count("GET", "/repos/r1/context/documents"),
    resyncs: () => count("POST", "/repos/r1/resync"),
  };
}

const pane = (path: string) => screen.getByRole("region", { name: path });
const listed = () => within(screen.getByRole("list", { name: "Project Context" })).getAllByRole("button");

describe("ProjectContextView", () => {
  it("lists documents, totals and the first document (AC-33)", async () => {
    setup();
    expect(await screen.findByText("Body text")).toBeInTheDocument();
    expect(listed().map((b) => b.textContent)).toEqual(["docs/a.mddocs", "docs/b.mddocs"]);
    expect(screen.getByText("Indexed: 2 files · ~1,501 tokens total")).toBeInTheDocument();
    expect(await screen.findByText("last indexed 5 minutes ago")).toBeInTheDocument();
    const right = within(pane("docs/a.md"));
    expect(right.getByText("~1,001 tokens")).toBeInTheDocument();
    expect(right.getByText("Used by 1 agent")).toBeInTheDocument();
    expect(right.getByText("abc1234")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit|new file|new folder|upload/i })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/coverage|chunks/i);
  });

  it("selects another document and shows its agent count (AC-32)", async () => {
    setup({ documents: [doc("docs/a.md"), doc("docs/b.md", 2000, 3)] });
    await screen.findByText("Body text");
    fireEvent.click(screen.getByRole("button", { name: /docs\/b\.md/ }));
    expect(within(pane("docs/b.md")).getByText("Used by 3 agents")).toBeInTheDocument();
  });

  it("renders hostile Markdown inert in the right pane (AC-16)", async () => {
    setup({
      routes: {
        [CONTENT]: {
          path: "docs/a.md",
          commit_sha: "abc1234",
          chars: 10,
          text: "# Heading A\n\n<script>alert(1)</script>\n\n![x](http://evil.example/p.png)",
        },
      },
    });
    expect(await screen.findByRole("heading", { name: "Heading A" })).toBeInTheDocument();
    expect(document.querySelector("script, img, textarea, [contenteditable]")).toBeNull();
  });

  it("filters by path and shows no-match (AC-9)", async () => {
    setup({ documents: [doc("SPEC.md"), doc("docs/Spec-A.md"), doc("docs/b.md")] });
    await screen.findByText("Body text");
    const filter = screen.getByRole("textbox", { name: "Filter documents" });
    fireEvent.change(filter, { target: { value: "spec" } });
    expect(listed().map((b) => b.textContent)).toEqual(["SPEC.mddocs", "docs/Spec-A.mddocs"]);
    fireEvent.change(filter, { target: { value: "zzz" } });
    expect(screen.getByText('No documents match "zzz".')).toBeInTheDocument();
  });

  it("shows a search icon in the filter (PC-AC-47)", async () => {
    setup();
    await screen.findByText("Body text");
    const filter = screen.getByRole("textbox", { name: "Filter documents" });
    expect(filter.parentElement!.querySelector("svg")).not.toBeNull();
  });

  it("uses focusable native controls (AC-30)", async () => {
    setup();
    await screen.findByText("Body text");
    const controls = [
      screen.getByRole("textbox", { name: "Filter documents" }),
      screen.getByRole("button", { name: "Re-index" }),
      ...listed(),
    ];
    for (const el of controls) {
      expect(["INPUT", "BUTTON"]).toContain(el.tagName);
      el.focus();
      expect(el).toHaveFocus();
    }
  });

  it("shows the empty state with a Re-index action (AC-31)", async () => {
    const { resyncs } = setup({ documents: [] });
    expect(await screen.findByText("No spec files yet")).toBeInTheDocument();
    expect(
      screen.getByText(
        "No Markdown documents found in acme/api at abc1234. Add them to the repository, then Re-index.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Re-index" }));
    expect(await screen.findByRole("button", { name: "Re-indexing…" })).toBeDisabled();
    expect(resyncs()).toBe(1);
  });

  it("shows the truncation notice (AC-2)", async () => {
    setup({ truncated: true });
    expect(await screen.findByText(/Showing the first 5,000 documents/)).toBeInTheDocument();
  });

  it("shows the not-cloned state (AC-3)", async () => {
    setup({ routes: { [DOCS]: reply(409, { error: { code: "repo_not_cloned", message: "x" } }) } });
    expect(await screen.findByText(/has not been cloned yet/)).toBeInTheDocument();
  });

  it("reloads the list when the index time advances (AC-34)", async () => {
    vi.useFakeTimers();
    const { index, listings, resyncs } = setup();
    await act(() => vi.advanceTimersByTimeAsync(10));
    fireEvent.click(screen.getByRole("button", { name: "Re-index" }));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByRole("button", { name: "Re-indexing…" })).toBeDisabled();
    expect(listings()).toBe(1);

    index.updatedAt = new Date(Date.now()).toISOString();
    await act(() => vi.advanceTimersByTimeAsync(1600));
    expect(screen.getByRole("button", { name: "Re-index" })).toBeEnabled();
    expect(listings()).toBe(2);
    expect(resyncs()).toBe(1);
  });

  it("stops waiting at once when the resync request fails", async () => {
    const { resyncs } = setup({
      routes: { [RESYNC]: reply(500, { error: { code: "internal", message: "boom" } }) },
    });
    await screen.findByText("Body text");
    fireEvent.click(screen.getByRole("button", { name: "Re-index" }));
    await waitFor(() => expect(resyncs()).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Re-index" })).toBeEnabled());
  });

  it("gives up after 60 s without an error (AC-34, EC-14)", async () => {
    vi.useFakeTimers();
    const { listings, resyncs } = setup();
    await act(() => vi.advanceTimersByTimeAsync(10));
    fireEvent.click(screen.getByRole("button", { name: "Re-index" }));
    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(screen.getByRole("button", { name: "Re-indexing…" })).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(1_100));
    expect(screen.getByRole("button", { name: "Re-index" })).toBeEnabled();
    expect(listings()).toBe(2);
    expect(resyncs()).toBe(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("ProjectContextPage", () => {
  it("shows the repository crumb (AC-6)", async () => {
    setup({
      ui: (
        <RepoProvider>
          <ProjectContextPage />
        </RepoProvider>
      ),
    });
    expect(await screen.findByText("acme/api / Project Context")).toBeInTheDocument();
  });
});
