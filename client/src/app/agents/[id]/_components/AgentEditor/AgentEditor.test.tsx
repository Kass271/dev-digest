import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import messages from "../../../../../../messages/en/agents.json";
import contextMessages from "../../../../../../messages/en/context.json";
import { ToastProvider } from "../../../../../lib/toast";

// Mutable fixtures for the Context tab; empty by default.
const ctx = vi.hoisted(() => ({
  repos: [] as { id: string; full_name: string }[],
  activeRepoId: null as string | null,
  documents: {} as Record<string, { path: string; chars: number; source: null; used_by_agents: number }[]>,
  attached: {} as Record<string, string[]>,
  skillRows: [] as { skill_id: string; paths: string[] }[],
  skills: [] as { id: string; enabled: boolean }[],
  links: [] as { skill_id: string; order: number }[],
}));
vi.mock("../../../../../lib/repo-context", () => ({
  useActiveRepo: () => ({ repoId: ctx.activeRepoId, repos: ctx.repos, reposLoaded: true }),
}));
vi.mock("../../../../../lib/hooks/project-context", () => ({
  useProjectDocuments: (repoId: string) => ({
    data: { commit_sha: "abc1234", truncated: false, documents: ctx.documents[repoId] ?? [] },
    error: null,
  }),
  useProjectAttachments: (repoId: string) => ({
    data: { agents: [{ agent_id: "ag1", paths: ctx.attached[repoId] ?? [] }], skills: ctx.skillRows },
    error: null,
  }),
  useSaveAgentContext: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useSaveSkillContext: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useAgentSkillLinksFor: () => [],
}));

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));
vi.mock("../../../../../lib/hooks/skills", () => ({
  useSkills: () => ({ data: ctx.skills, isLoading: false, isError: false }),
  useAgentSkills: () => ({ data: ctx.links, isLoading: false, isError: false }),
  useSetAgentSkills: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { AgentEditor } from "./AgentEditor";
import { VALID_TABS } from "./constants";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.assign(ctx, { repos: [], activeRepoId: null, documents: {}, attached: {}, skillRows: [], skills: [], links: [] });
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

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ agents: messages, context: contextMessages }}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function Tabbed() {
  const [tab, setTab] = React.useState("context");
  return <AgentEditor agent={AGENT} tab={tab} onTab={setTab} />;
}

const doc = (path: string, chars: number) => ({ path, chars, source: null, used_by_agents: 0 });

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("has a Skills tab that renders the SkillsTab", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="skills" onTab={() => {}} />);
    expect(screen.getAllByText("Skills").length).toBeGreaterThan(0);
    expect(screen.getByText("No skills yet")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).not.toBeInTheDocument();
  });
});

describe("Agent Editor Context tab", () => {
  const twoRepos = () => {
    ctx.repos = [
      { id: "r1", full_name: "acme/one" },
      { id: "r2", full_name: "acme/two" },
    ];
    ctx.activeRepoId = "r2";
    ctx.documents = { r1: [doc("docs/one.md", 100)], r2: [doc("docs/two.md", 100)] };
    ctx.attached = { r1: ["docs/one.md"] };
  };

  it("offers Config, Skills, Context in order, on the active repository (AC-35)", () => {
    twoRepos();
    renderWithIntl(<Tabbed />);
    expect(VALID_TABS).toEqual(["config", "skills", "context"]);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names.filter((n) => ["Config", "Skills", "Context"].includes(n ?? ""))).toEqual(["Config", "Skills", "Context"]);
    expect(screen.getByRole("combobox", { name: "Repository" })).toHaveValue("r2");
    expect(screen.getByRole("checkbox", { name: "docs/two.md" })).not.toBeChecked();
  });

  it("keeps the draft across tabs and confirms before switching repository (AC-35)", () => {
    twoRepos();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithIntl(<Tabbed />);
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/two.md" }));
    fireEvent.click(screen.getByRole("button", { name: "Config" }));
    fireEvent.click(screen.getByRole("button", { name: "Context" }));
    expect(screen.getByRole("checkbox", { name: "docs/two.md" })).toBeChecked();

    const picker = screen.getByRole("combobox", { name: "Repository" });
    fireEvent.change(picker, { target: { value: "r1" } });
    expect(confirm).toHaveBeenCalledWith("Discard unsaved changes?");
    expect(picker).toHaveValue("r2");

    confirm.mockReturnValue(true);
    fireEvent.change(picker, { target: { value: "r1" } });
    expect(screen.getByRole("checkbox", { name: "docs/one.md" })).toBeChecked();
  });

  it("asks to import a repository when there is none (AC-35)", () => {
    renderWithIntl(<Tabbed />);
    expect(screen.getByText("Import a repository to attach project documents.")).toBeInTheDocument();
  });

  it("shows the effective footer of the agent and its enabled skills (AC-11)", () => {
    ctx.repos = [{ id: "r1", full_name: "acme/one" }];
    ctx.documents = { r1: [doc("docs/a.md", 4001), doc("docs/c.md", 1000), doc("docs/d.md", 900)] };
    ctx.attached = { r1: ["docs/a.md"] };
    ctx.skills = [
      { id: "s", enabled: true },
      { id: "t", enabled: false },
    ];
    ctx.links = [
      { skill_id: "s", order: 0 },
      { skill_id: "t", order: 1 },
    ];
    ctx.skillRows = [
      { skill_id: "s", paths: ["docs/a.md", "docs/c.md"] },
      { skill_id: "t", paths: ["docs/d.md"] },
    ];
    renderWithIntl(<Tabbed />);
    const footer = screen.getByTestId("context-budget");
    expect(footer).toHaveTextContent("Tokens Total: ~1,251 per model call · 5,001 / 60,000 chars");
    expect(footer).toHaveTextContent("A large PR reviewed file by file pays this once per model call.");
    expect(footer).toHaveTextContent("Injected as an untrusted block (## Project context) into every run.");
  });
});
