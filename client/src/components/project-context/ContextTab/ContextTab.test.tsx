import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import type { ProjectDocument } from "@devdigest/shared";
import { renderWithProviders, mockFetch, reply, type FetchCall } from "../../../test/render";
import { RepoProvider } from "../../../lib/repo-context";
import { useContextDraft } from "../useContextDraft";
import { ContextTab } from "./ContextTab";

vi.mock("next/navigation", () => ({ usePathname: () => "/agents/ag1" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const doc = (path: string, chars: number | null = 400, used = 0): ProjectDocument => ({
  path,
  chars,
  source: "docs",
  used_by_agents: used,
});

const DOCS = "GET /repos/r1/context/documents";
const ATTACHMENTS = "GET /repos/r1/context/attachments";
const SAVE = "PUT /repos/r1/context/attachments/agents/ag1";

const agentRow = (paths: string[], missing: string[] = []) => ({
  agent_id: "ag1",
  paths,
  missing_paths: missing,
  effective_chars: 0,
  effective_count: paths.length,
});

function Harness() {
  const { draft, onDraftChange } = useContextDraft("ag1");
  return (
    <ContextTab mode="agent" targetId="ag1" draft={draft} onDraftChange={onDraftChange} effectiveSkillIds={[]} />
  );
}

function setup({
  documents = [doc("docs/a.md"), doc("docs/b.md")],
  attached = [] as string[],
  missing = [] as string[],
  truncated = false,
  routes = {} as Record<string, unknown>,
} = {}) {
  let current = attached;
  const fetch = mockFetch({
    "GET /repos": [{ id: "r1", full_name: "acme/api" }],
    [DOCS]: { commit_sha: "abc1234", truncated, documents },
    [ATTACHMENTS]: () => ({ commit_sha: "abc1234", agents: [agentRow(current, missing)], skills: [] }),
    [SAVE]: (c: FetchCall) => {
      current = (c.body as { paths: string[] }).paths;
      return agentRow(current);
    },
    ...routes,
  });
  const { qc } = renderWithProviders(
    <RepoProvider>
      <Harness />
    </RepoProvider>,
  );
  return { ...fetch, qc };
}

const box = (path: string) => screen.getByRole("checkbox", { name: path });
const ready = () => screen.findByRole("checkbox", { name: "docs/a.md" });
const saveBtn = () => screen.getByRole("button", { name: "Save" });
const budget = () => screen.getByTestId("context-budget");

describe("ContextTab", () => {
  it("lists attached first, saves the selection and toasts (AC-7)", async () => {
    const { calls } = setup({ documents: [doc("docs/0.md"), doc("docs/a.md"), doc("docs/b.md")], attached: ["docs/a.md"] });
    await ready();
    expect(screen.getAllByRole("checkbox")[0]).toHaveAccessibleName("docs/a.md");
    expect(box("docs/a.md")).toBeChecked();
    expect(screen.getByText("1 of 3 attached")).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();

    fireEvent.click(box("docs/b.md"));
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Project context saved")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ paths: ["docs/a.md", "docs/b.md"] });
    expect(box("docs/b.md")).toBeChecked();
    expect(saveBtn()).toBeDisabled();
  });

  it("shows per-document and total estimates, never 'Chunks' (AC-10)", async () => {
    setup({ documents: [doc("docs/a.md", 4001), doc("docs/b.md", 2000)] });
    await ready();
    expect(screen.getByText("~1,001 tokens")).toBeInTheDocument();
    expect(screen.getByText("~500 tokens")).toBeInTheDocument();
    fireEvent.click(box("docs/a.md"));
    fireEvent.click(box("docs/b.md"));
    expect(budget()).toHaveTextContent("Tokens Total: ~1,501 per model call · 6,001 / 60,000 chars");
    expect(document.body.textContent).not.toMatch(/chunks/i);
  });

  it("filters by path (AC-9)", async () => {
    setup({ documents: [doc("docs/a.md"), doc("docs/Spec-A.md"), doc("SPEC.md")] });
    await ready();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter documents" }), { target: { value: "spec" } });
    expect(screen.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual(["SPEC.md", "docs/Spec-A.md"]);
  });

  it("warns and disables Save over the limit, not at it (AC-12)", async () => {
    setup({ documents: [doc("docs/a.md", 60_000), doc("docs/b.md", 1), doc("docs/big.md", null)] });
    await ready();
    fireEvent.click(box("docs/a.md"));
    expect(saveBtn()).toBeEnabled();
    fireEvent.click(box("docs/b.md"));
    expect(screen.getByRole("alert")).toHaveTextContent("over the 60,000-character limit");
    expect(saveBtn()).toBeDisabled();
    fireEvent.click(box("docs/b.md"));
    fireEvent.click(box("docs/big.md"));
    expect(screen.getByRole("alert")).toHaveTextContent("too large to read");
    expect(screen.getByText("Too large to read")).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
  });

  it("badges a missing attachment and detaches it on save (AC-17)", async () => {
    const { calls } = setup({ attached: ["docs/old.md"], missing: ["docs/old.md"] });
    await ready();
    expect(screen.getByText("Missing")).toBeInTheDocument();
    expect(box("docs/old.md")).toBeChecked();
    fireEvent.click(box("docs/old.md"));
    fireEvent.click(saveBtn());
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ paths: [] }));
  });

  it("keeps the selection and shows a save error inline", async () => {
    setup({
      routes: {
        [SAVE]: reply(422, {
          error: { code: "context_budget_exceeded", message: "x", details: { agent_id: null, agent_name: null, chars: 70000, limit: 60000 } },
        }),
      },
    });
    await ready();
    fireEvent.click(box("docs/a.md"));
    fireEvent.click(saveBtn());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "These documents total 70,000 characters; the limit is 60,000 per model call.",
    );
    expect(box("docs/a.md")).toBeChecked();
  });

  it("keeps the loaded list when a background refetch fails", async () => {
    let fail = false;
    const { qc } = setup({
      routes: {
        [DOCS]: () =>
          fail
            ? reply(500, { error: { code: "internal", message: "x" } })
            : { commit_sha: "abc1234", truncated: false, documents: [doc("docs/a.md")] },
      },
    });
    await ready();
    fireEvent.click(box("docs/a.md"));
    fail = true;
    await act(() => qc.refetchQueries());
    await waitFor(() => expect(qc.getQueryCache().getAll().some((q) => q.state.status === "error")).toBe(true));
    expect(box("docs/a.md")).toBeChecked();
    expect(saveBtn()).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("shows the empty state (AC-31)", async () => {
    setup({ documents: [] });
    expect(await screen.findByText("No documents found")).toBeInTheDocument();
  });

  it("shows the not-cloned state (AC-3)", async () => {
    setup({ routes: { [DOCS]: reply(409, { error: { code: "repo_not_cloned", message: "x" } }) } });
    expect(await screen.findByText(/has not been cloned yet/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Repository" })).toBeInTheDocument();
  });

  it("shows the truncation notice (AC-2)", async () => {
    setup({ truncated: true });
    expect(await screen.findByText(/Showing the first 5,000 documents/)).toBeInTheDocument();
  });

  it("uses focusable native controls named after the document (AC-30)", async () => {
    setup();
    await ready();
    // Save is disabled, so not focusable, until there is a draft.
    fireEvent.click(box("docs/a.md"));
    fireEvent.click(screen.getByRole("button", { name: "Preview docs/a.md" }));
    const controls = [
      saveBtn(),
      screen.getByRole("button", { name: "Attached" }),
      screen.getByRole("combobox", { name: "Repository" }),
      screen.getByRole("textbox", { name: "Filter documents" }),
      box("docs/a.md"),
      screen.getByRole("button", { name: "Preview docs/a.md" }),
    ];
    for (const el of controls) {
      expect(["SELECT", "INPUT", "BUTTON"]).toContain(el.tagName);
      el.focus();
      expect(el).toHaveFocus();
    }
  });

  it("previews a document and attaches it to the draft only (AC-37)", async () => {
    const { calls } = setup({
      documents: [doc("docs/a.md", 2000, 2)],
      routes: {
        "GET /repos/r1/context/documents/content": { path: "docs/a.md", commit_sha: "abc1234", chars: 2000, text: "Body text" },
      },
    });
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Preview docs/a.md" }));
    expect(await screen.findByText("Body text")).toBeInTheDocument();
    expect(screen.getByText("Used by 2 agents")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Attach" }));
    expect(screen.getByRole("button", { name: "Attached" })).toBeInTheDocument();
    expect(box("docs/a.md")).toBeChecked();
    expect(saveBtn()).toBeEnabled();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });
});
