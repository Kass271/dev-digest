import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { SkillDetail } from "@devdigest/shared";
import { renderWithProviders, mockFetch } from "../../../../../test/render";
import { RepoProvider } from "../../../../../lib/repo-context";
import { SKILL_TABS, type SkillTab } from "../../../constants";
import { SkillEditor } from "./SkillEditor";
import { buildPatch } from "./useSkillDraft";

vi.mock("next/navigation", () => ({ usePathname: () => "/skills/s1" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SKILL: SkillDetail = {
  id: "s1",
  name: "pr-quality-rubric",
  description: "",
  type: "rubric",
  source: "manual",
  body: "# Saved heading",
  enabled: true,
  version: 1,
  needs_vetting: false,
  used_by: [],
};

function Harness({
  onDirtyChange,
  skill = SKILL,
  initialTab = "config",
}: {
  onDirtyChange?: (d: boolean) => void;
  skill?: SkillDetail;
  initialTab?: SkillTab;
}) {
  const [tab, setTab] = React.useState<SkillTab>(initialTab);
  return <SkillEditor skill={skill} tab={tab} onTab={setTab} onDeleted={() => {}} onDirtyChange={onDirtyChange} />;
}

const USED: SkillDetail = {
  ...SKILL,
  used_by: ["a1", "a2", "a3"].map((id) => ({ agent_id: id, name: `agent-${id}` })),
};

function renderContext(onDirtyChange?: (d: boolean) => void) {
  const doc = (path: string, chars: number) => ({ path, chars, source: "docs", used_by_agents: 0 });
  mockFetch({
    "GET /repos": [{ id: "r1", full_name: "acme/api" }],
    "GET /repos/r1/context/documents": {
      commit_sha: "abc1234",
      truncated: false,
      documents: [doc("docs/a.md", 4001), doc("docs/b.md", 2000)],
    },
    "GET /repos/r1/context/attachments": { commit_sha: "abc1234", agents: [], skills: [] },
    "GET /skills": [],
    "GET /agents/a1/skills": [],
    "GET /agents/a2/skills": [],
    "GET /agents/a3/skills": [],
  });
  renderWithProviders(
    <RepoProvider>
      <Harness skill={USED} initialTab="context" onDirtyChange={onDirtyChange} />
    </RepoProvider>,
  );
}

describe("SkillEditor", () => {
  it("keeps the draft across tabs and previews the draft, not the saved body", () => {
    mockFetch({});
    const onDirtyChange = vi.fn();
    renderWithProviders(<Harness onDirtyChange={onDirtyChange} />);
    fireEvent.change(screen.getByLabelText("Skill body editor"), { target: { value: "# Draft heading" } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByText("Preview"));
    expect(screen.getByRole("heading", { name: "Draft heading" })).toBeInTheDocument();
    expect(screen.queryByText("Saved heading")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Config"));
    expect(screen.getByLabelText("Skill body editor")).toHaveValue("# Draft heading");
    expect(screen.getByText("unsaved")).toBeInTheDocument();
  });

  it("has no Evals tab", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    expect(screen.queryByText("Evals")).not.toBeInTheDocument();
    ["Config", "Context", "Preview", "Stats", "Versions"].forEach((l) => expect(screen.getByText(l)).toBeInTheDocument());
  });

  it("guards reload/close with beforeunload while dirty", () => {
    mockFetch({});
    const add = vi.spyOn(window, "addEventListener");
    renderWithProviders(<Harness />);
    expect(add.mock.calls.some(([type]) => type === "beforeunload")).toBe(false);
    fireEvent.change(screen.getByLabelText("Skill body editor"), { target: { value: "x" } });
    expect(add.mock.calls.some(([type]) => type === "beforeunload")).toBe(true);
    add.mockRestore();
  });
});

describe("SkillEditor Context tab", () => {
  it("orders the tabs Config, Context, Preview, Stats, Versions (AC-35)", () => {
    expect([...SKILL_TABS]).toEqual(["config", "context", "preview", "stats", "versions"]);
  });

  it("shows the inherit note and only the agent count as usage (AC-8)", async () => {
    renderContext();
    expect(await screen.findByRole("checkbox", { name: "docs/a.md" })).toBeInTheDocument();
    expect(screen.getByText("Any agent using this skill inherits these documents.")).toBeInTheDocument();
    expect(screen.getByText("Used by 3 agents")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/chunks|coverage|runs/i);
  });

  it("shows estimates and keeps the selection across tabs, reported as dirty (AC-10)", async () => {
    const onDirtyChange = vi.fn();
    renderContext(onDirtyChange);
    await screen.findByRole("checkbox", { name: "docs/a.md" });
    expect(screen.getByText("~1,001 tokens")).toBeInTheDocument();
    expect(screen.getByText("~500 tokens")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/a.md" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/b.md" }));
    expect(screen.getByTestId("context-budget")).toHaveTextContent(
      "Tokens Total: ~1,501 per model call · 6,001 / 60,000 chars",
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByText("Config"));
    fireEvent.click(screen.getByText("Context"));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "docs/a.md" })).toBeChecked());
    expect(screen.getByRole("checkbox", { name: "docs/b.md" })).toBeChecked();
  });
});

describe("buildPatch", () => {
  const base = { id: "s1", version: 7, name: "n", description: "d", type: "rubric" as const, body: "b" };
  it("sends only changed fields with expected_version; note only with a body change", () => {
    expect(buildPatch(base, { ...base, name: "m" }, "ignored")).toEqual({ expected_version: 7, name: "m" });
    expect(buildPatch(base, { ...base, body: "c" }, "  why ")).toEqual({
      expected_version: 7,
      body: "c",
      version_note: "why",
    });
  });
});
