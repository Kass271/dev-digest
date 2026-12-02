import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { SkillDetail, SkillVersion } from "@devdigest/shared";
import { renderWithProviders, mockFetch } from "../../../../../../../test/render";
import { VersionsTab } from "./VersionsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SKILL: SkillDetail = {
  id: "s1",
  name: "r",
  description: "",
  type: "rubric",
  source: "manual",
  body: "a\nnew",
  enabled: true,
  version: 3,
  needs_vetting: false,
  used_by: [],
};

const v = (version: number, body: string, note = ""): SkillVersion => ({
  skill_id: "s1",
  version,
  body,
  note,
  created_at: "2026-12-01T10:00:00.000Z",
});

// Server returns newest first.
const VERSIONS = [v(3, "a\nnew", "tightened"), v(2, "a\nnew", "same body"), v(1, "a\nold", "initial")];

describe("VersionsTab", () => {
  it("lists versions newest first with notes and the Current badge", async () => {
    mockFetch({ "GET /skills/s1/versions": VERSIONS });
    renderWithProviders(<VersionsTab skill={SKILL} draftDirty={false} />);
    await screen.findByText("tightened");
    const rows = screen.getAllByTestId(/version-row-/).map((r) => r.dataset.testid);
    expect(rows).toEqual(["version-row-3", "version-row-2", "version-row-1"]);
    expect(within(screen.getByTestId("version-row-3")).getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("3 versions")).toBeInTheDocument();
  });

  it("disables Restore when the body is identical to the current one", async () => {
    mockFetch({ "GET /skills/s1/versions": VERSIONS });
    renderWithProviders(<VersionsTab skill={SKILL} draftDirty={false} />);
    await screen.findByText("same body");
    expect(within(screen.getByTestId("version-row-2")).getByRole("button", { name: "Restore" })).toBeDisabled();
    expect(within(screen.getByTestId("version-row-1")).getByRole("button", { name: "Restore" })).toBeEnabled();
  });

  it("blocks Restore while the draft is dirty", async () => {
    mockFetch({ "GET /skills/s1/versions": VERSIONS });
    renderWithProviders(<VersionsTab skill={SKILL} draftDirty />);
    await screen.findByText("initial");
    expect(within(screen.getByTestId("version-row-1")).getByRole("button", { name: "Restore" })).toBeDisabled();
  });

  it("Restore confirms, then calls the endpoint with expected_version", async () => {
    const { calls } = mockFetch({
      "GET /skills/s1/versions": VERSIONS,
      "POST /skills/s1/versions/1/restore": { ...SKILL, version: 4, body: "a\nold" },
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderWithProviders(<VersionsTab skill={SKILL} draftDirty={false} />);
    await screen.findByText("initial");
    const btn = within(screen.getByTestId("version-row-1")).getByRole("button", { name: "Restore" });
    fireEvent.click(btn);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    fireEvent.click(btn);
    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")).toEqual({
        method: "POST",
        path: "/skills/s1/versions/1/restore",
        body: { expected_version: 3 },
      }),
    );
  });

  it("Diff opens a modal with added and removed lines", async () => {
    mockFetch({ "GET /skills/s1/versions": VERSIONS });
    const { container } = renderWithProviders(<VersionsTab skill={SKILL} draftDirty={false} />);
    await screen.findByText("initial");
    fireEvent.click(within(screen.getByTestId("version-row-1")).getByText("Diff"));
    expect(screen.getByText("v1 → v3 (current)")).toBeInTheDocument();
    expect(container.querySelector('[data-kind="del"]')).toHaveTextContent("old");
    expect(container.querySelector('[data-kind="add"]')).toHaveTextContent("new");
  });
});
