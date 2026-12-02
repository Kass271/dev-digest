import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { SkillDetail } from "@devdigest/shared";
import { renderWithProviders, mockFetch } from "../../../../../test/render";
import type { SkillTab } from "../../../constants";
import { SkillEditor } from "./SkillEditor";
import { buildPatch } from "./useSkillDraft";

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

function Harness({ onDirtyChange }: { onDirtyChange?: (d: boolean) => void }) {
  const [tab, setTab] = React.useState<SkillTab>("config");
  return <SkillEditor skill={SKILL} tab={tab} onTab={setTab} onDeleted={() => {}} onDirtyChange={onDirtyChange} />;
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
    ["Config", "Preview", "Stats", "Versions"].forEach((l) => expect(screen.getByText(l)).toBeInTheDocument());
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
