import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { SkillDetail } from "@devdigest/shared";
import { renderWithProviders, mockFetch } from "../../../../../../../test/render";
import { DeleteSkillDialog } from "./DeleteSkillDialog";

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
  body: "# b",
  enabled: true,
  version: 2,
  needs_vetting: false,
  used_by: [
    { agent_id: "a1", name: "Security Reviewer" },
    { agent_id: "a2", name: "Style Bot" },
  ],
};

describe("DeleteSkillDialog", () => {
  it("lists the agents the skill is linked to", () => {
    mockFetch({});
    renderWithProviders(<DeleteSkillDialog skill={SKILL} onClose={() => {}} onDeleted={() => {}} />);
    expect(screen.getByText("Linked to 2 agents:")).toBeInTheDocument();
    expect(screen.getByText("Security Reviewer")).toBeInTheDocument();
    expect(screen.getByText("Style Bot")).toBeInTheDocument();
  });

  it("confirm calls DELETE and then onDeleted", async () => {
    const { calls } = mockFetch({ "DELETE /skills/s1": { ok: true, unlinked_agents: 2 } });
    const onDeleted = vi.fn();
    renderWithProviders(<DeleteSkillDialog skill={SKILL} onClose={() => {}} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByText("Delete skill"));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(calls).toEqual([{ method: "DELETE", path: "/skills/s1", body: undefined }]);
  });
});
