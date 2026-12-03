import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { SkillDetail } from "@devdigest/shared";
import { renderWithProviders, mockFetch, reply } from "../../../../../../../test/render";
import { useSkillDraft } from "../../useSkillDraft";
import { ConfigTab } from "./ConfigTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SKILL: SkillDetail = {
  id: "s1",
  name: "pr-quality-rubric",
  description: "Scores PR hygiene",
  type: "rubric",
  source: "manual",
  body: "# Rubric\n- small PRs",
  enabled: true,
  version: 3,
  needs_vetting: false,
  used_by: [],
};

function Harness({ skill = SKILL }: { skill?: SkillDetail }) {
  const draft = useSkillDraft(skill);
  return <ConfigTab skill={skill} draft={draft} onDeleted={() => {}} />;
}

const body = () => screen.getByLabelText("Skill body editor");
const save = () => screen.getByText("Save skill").closest("button")!;

describe("ConfigTab", () => {
  it("shows the unsaved badge after typing and the vN+1 hint", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(screen.getByText(/Saving snapshots the body as/)).toHaveTextContent("Saving snapshots the body as v4");
    fireEvent.change(body(), { target: { value: "# Rubric\n- tiny PRs" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it("saves only changed fields + version_note + expected_version", async () => {
    const { calls } = mockFetch({ "PUT /skills/s1": { ...SKILL, body: "new body", version: 4 } });
    renderWithProviders(<Harness />);
    fireEvent.change(body(), { target: { value: "new body" } });
    fireEvent.change(screen.getByLabelText("Version note"), { target: { value: "tightened" } });
    fireEvent.click(save());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      method: "PUT",
      path: "/skills/s1",
      body: { expected_version: 3, body: "new body", version_note: "tightened" },
    });
    expect(await screen.findByText("Saved as v4")).toBeInTheDocument();
  });

  it("a metadata-only save sends no body and no note", async () => {
    const { calls } = mockFetch({ "PUT /skills/s1": { ...SKILL, description: "new" } });
    renderWithProviders(<Harness />);
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "new" } });
    expect(screen.queryByLabelText("Version note")).not.toBeInTheDocument();
    fireEvent.click(save());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ expected_version: 3, description: "new" });
  });

  it("Cancel resets the draft", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    fireEvent.change(body(), { target: { value: "changed" } });
    fireEvent.click(screen.getByText("Cancel"));
    expect(body()).toHaveValue(SKILL.body);
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
  });

  it("a 409 version_conflict shows the conflict banner; Reload discards the draft", async () => {
    mockFetch({
      "PUT /skills/s1": reply(409, {
        error: { code: "version_conflict", message: "conflict", details: { current_version: 5 } },
      }),
      "GET /skills/s1": { ...SKILL, body: "server body", version: 5 },
    });
    renderWithProviders(<Harness />);
    fireEvent.change(body(), { target: { value: "mine" } });
    fireEvent.click(save());
    expect(await screen.findByText("This skill was changed elsewhere (now v5).")).toBeInTheDocument();
    expect(body()).toHaveValue("mine"); // edits are kept
    fireEvent.click(screen.getByText("Reload"));
    await waitFor(() => expect(body()).toHaveValue("server body"));
    expect(screen.queryByText(/changed elsewhere/)).not.toBeInTheDocument();
  });

  it("Copy my draft copies to the clipboard, then reloads", async () => {
    mockFetch({
      "PUT /skills/s1": reply(409, {
        error: { code: "version_conflict", message: "conflict", details: { current_version: 5 } },
      }),
      "GET /skills/s1": { ...SKILL, body: "server body", version: 5 },
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderWithProviders(<Harness />);
    fireEvent.change(body(), { target: { value: "mine" } });
    fireEvent.click(save());
    fireEvent.click(await screen.findByText("Copy my draft"));
    await waitFor(() => expect(body()).toHaveValue("server body"));
    expect(writeText).toHaveBeenCalledWith("mine");
  });

  it("a failed Reload shows the inline error and keeps the banner", async () => {
    mockFetch({
      "PUT /skills/s1": reply(409, {
        error: { code: "version_conflict", message: "conflict", details: { current_version: 5 } },
      }),
      "GET /skills/s1": reply(500, { error: { code: "internal", message: "boom" } }),
    });
    renderWithProviders(<Harness />);
    fireEvent.change(body(), { target: { value: "mine" } });
    fireEvent.click(save());
    fireEvent.click(await screen.findByText("Reload"));
    expect(await screen.findByText(/Couldn.t save: .*boom/)).toBeInTheDocument();
    expect(screen.getByText(/changed elsewhere/)).toBeInTheDocument();
    expect(body()).toHaveValue("mine");
  });

  it("shows name_taken inline", async () => {
    mockFetch({ "PUT /skills/s1": reply(409, { error: { code: "name_taken", message: "dup" } }) });
    renderWithProviders(<Harness />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "other-name" } });
    fireEvent.click(save());
    expect(await screen.findByText("A skill with this name already exists.")).toBeInTheDocument();
  });

  it("a 20,001-char body blocks Save", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    fireEvent.change(body(), { target: { value: "a".repeat(20_001) } });
    expect(save()).toBeDisabled();
    expect(screen.getByText("The body is 20,001 characters; the limit is 20,000.")).toBeInTheDocument();
  });

  it("a 201-char version note blocks Save", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    fireEvent.change(body(), { target: { value: "changed" } });
    fireEvent.change(screen.getByLabelText("Version note"), { target: { value: "n".repeat(201) } });
    expect(save()).toBeDisabled();
    expect(screen.getByText("The note is 201 characters; the limit is 200.")).toBeInTheDocument();
  });

  it("a too-long note no longer blocks Save once the body is back to saved", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "new" } });
    fireEvent.change(body(), { target: { value: "changed" } });
    fireEvent.change(screen.getByLabelText("Version note"), { target: { value: "n".repeat(201) } });
    expect(save()).toBeDisabled();
    fireEvent.change(body(), { target: { value: SKILL.body } });
    expect(screen.queryByLabelText("Version note")).not.toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it("the Enabled switch has an accessible name", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    expect(screen.getByRole("switch", { name: "Enabled" })).toBeChecked();
  });

  it("an invalid name blocks Save", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bad Name" } });
    expect(save()).toBeDisabled();
  });

  it("Delete opens the confirm dialog", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    fireEvent.click(screen.getByText("Delete"));
    expect(screen.getByText("Delete “pr-quality-rubric”?")).toBeInTheDocument();
  });

  it("the Type select has an accessible name (F-23)", () => {
    mockFetch({});
    renderWithProviders(<Harness />);
    expect(screen.getByRole("combobox", { name: "Type" })).toHaveValue("rubric");
  });
});
