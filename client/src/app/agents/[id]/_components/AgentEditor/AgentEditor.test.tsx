import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { renderWithProviders, mockFetch, reply } from "../../../../../test/render";
import { RepoProvider } from "../../../../../lib/repo-context";

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/agents/ag1" }));

import { AgentEditor } from "./AgentEditor";
import { VALID_TABS } from "./constants";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets and injection",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

/** Stub the API behind the editor's data hooks; empty by default. */
function serve({
  repos = [] as { id: string; full_name: string }[],
  documents = {} as Record<string, ReturnType<typeof doc>[]>,
  attached = {} as Record<string, string[]>,
  skillRows = [] as { skill_id: string; paths: string[] }[],
  skills = [] as { id: string; enabled: boolean }[],
  links = [] as { skill_id: string; order: number }[],
  overrides = {} as Record<string, unknown>,
} = {}) {
  const routes: Record<string, unknown> = {
    "GET /repos": repos,
    "GET /skills": skills,
    "GET /agents/ag1/skills": links,
  };
  for (const { id } of repos) {
    routes[`GET /repos/${id}/context/documents`] = {
      commit_sha: "abc1234",
      truncated: false,
      documents: documents[id] ?? [],
    };
    routes[`GET /repos/${id}/context/attachments`] = {
      commit_sha: "abc1234",
      agents: [{ agent_id: "ag1", paths: attached[id] ?? [] }],
      skills: skillRows,
    };
  }
  mockFetch({ ...routes, ...overrides });
}

function renderEditor(ui: React.ReactElement) {
  return renderWithProviders(<RepoProvider>{ui}</RepoProvider>);
}

function Tabbed() {
  const [tab, setTab] = React.useState("context");
  return <AgentEditor agent={AGENT} tab={tab} onTab={setTab} />;
}

const doc = (path: string, chars: number) => ({ path, chars, source: null, used_by_agents: 0 });

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    serve();
    renderEditor(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("has a Skills tab that renders the SkillsTab", async () => {
    serve();
    renderEditor(<AgentEditor agent={AGENT} tab="skills" onTab={() => {}} />);
    expect(screen.getAllByText("Skills").length).toBeGreaterThan(0);
    expect(await screen.findByText("No skills yet")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).not.toBeInTheDocument();
  });
});

describe("Agent Editor Context tab", () => {
  const twoRepos = () => {
    localStorage.setItem("dd-repo", "r2");
    serve({
      repos: [
        { id: "r1", full_name: "acme/one" },
        { id: "r2", full_name: "acme/two" },
      ],
      documents: { r1: [doc("docs/one.md", 100)], r2: [doc("docs/two.md", 100)] },
      attached: { r1: ["docs/one.md"] },
    });
  };
  const box = (name: string) => screen.findByRole("checkbox", { name });

  it("offers Config, Skills, Context, Evals in order, on the active repository (AC-35)", async () => {
    twoRepos();
    renderEditor(<Tabbed />);
    expect(VALID_TABS).toEqual(["config", "skills", "context", "evals"]);
    expect(await box("docs/two.md")).not.toBeChecked();
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names.filter((n) => ["Config", "Skills", "Context", "Evals"].includes(n ?? ""))).toEqual([
      "Config",
      "Skills",
      "Context",
      "Evals",
    ]);
    expect(screen.getByRole("combobox", { name: "Repository" })).toHaveValue("r2");
  });

  it("keeps the draft across tabs and confirms before switching repository (AC-35)", async () => {
    twoRepos();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderEditor(<Tabbed />);
    fireEvent.click(await box("docs/two.md"));
    fireEvent.click(screen.getByRole("button", { name: "Config" }));
    fireEvent.click(screen.getByRole("button", { name: "Context" }));
    expect(await box("docs/two.md")).toBeChecked();

    const picker = screen.getByRole("combobox", { name: "Repository" });
    fireEvent.change(picker, { target: { value: "r1" } });
    expect(confirm).toHaveBeenCalledWith("Discard unsaved changes?");
    expect(picker).toHaveValue("r2");

    confirm.mockReturnValue(true);
    fireEvent.change(picker, { target: { value: "r1" } });
    expect(await box("docs/one.md")).toBeChecked();
  });

  it("asks to import a repository when there is none (AC-35)", async () => {
    serve();
    renderEditor(<Tabbed />);
    expect(await screen.findByText("Import a repository to attach project documents.")).toBeInTheDocument();
  });

  it("shows the effective footer of the agent and its enabled skills (AC-11)", async () => {
    serve({
      repos: [{ id: "r1", full_name: "acme/one" }],
      documents: { r1: [doc("docs/a.md", 4001), doc("docs/c.md", 1000), doc("docs/d.md", 900)] },
      attached: { r1: ["docs/a.md"] },
      skills: [
        { id: "s", enabled: true },
        { id: "t", enabled: false },
      ],
      links: [
        { skill_id: "s", order: 0 },
        { skill_id: "t", order: 1 },
      ],
      skillRows: [
        { skill_id: "s", paths: ["docs/a.md", "docs/c.md"] },
        { skill_id: "t", paths: ["docs/d.md"] },
      ],
    });
    renderEditor(<Tabbed />);
    const footer = await screen.findByTestId("context-budget");
    await vi.waitFor(() =>
      expect(footer).toHaveTextContent("Tokens Total: ~1,251 per model call · 5,001 / 60,000 chars"),
    );
    expect(footer).toHaveTextContent("A large PR reviewed file by file pays this once per model call.");
    expect(footer).toHaveTextContent("Injected as an untrusted block (## Project context) into every run.");
  });

  it("keeps Save disabled when the linked skills cannot be loaded", async () => {
    serve({
      repos: [{ id: "r1", full_name: "acme/one" }],
      documents: { r1: [doc("docs/a.md", 100)] },
      overrides: { "GET /agents/ag1/skills": reply(500, { error: { code: "internal", message: "x" } }) },
    });
    const { qc } = renderEditor(<Tabbed />);
    fireEvent.click(await box("docs/a.md"));
    await vi.waitFor(() => expect(qc.getQueryCache().getAll().some((q) => q.state.status === "error")).toBe(true));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
