import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { ConventionCandidate } from "@devdigest/shared";
import { renderWithProviders, mockFetch, type FetchCall } from "../../../../../../test/render";
import { useConventions } from "@/lib/hooks/conventions";
import { skillKeys } from "@/lib/hooks/skills";
import { ConventionCard } from "./ConventionCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const C: ConventionCandidate = {
  id: "c1",
  rule: "Route handlers return typed error envelopes",
  evidence_path: "src/routes/users.ts",
  evidence_snippet: "return reply.code(404).send({ error })",
  confidence: 0.91,
  accepted: false,
};

/** Renders the repo's list through the real query hook, like the page does. */
function Harness() {
  const { data } = useConventions("r1");
  return (
    <>
      {(data ?? []).map((c) => (
        <ConventionCard key={c.id} candidate={c} repoId="r1" />
      ))}
    </>
  );
}

const LIST = "GET /repos/r1/conventions";
const writes = (calls: FetchCall[]) => calls.filter((c) => c.method !== "GET");

async function setup(candidate: ConventionCandidate = C) {
  const utils = renderWithProviders(<Harness />);
  await screen.findByText(candidate.rule);
  return utils;
}

describe("ConventionCard", () => {
  it("renders the rule, evidence and confidence", async () => {
    mockFetch({ [LIST]: [C] });
    await setup();
    expect(screen.getByText(C.rule)).toBeInTheDocument();
    expect(screen.getByText("src/routes/users.ts")).toBeInTheDocument();
    expect(screen.getByText(C.evidence_snippet).tagName).toBe("PRE");
    expect(screen.getByText("91%")).toBeInTheDocument();
  });

  it("Accept as Skill POSTs accept, shows Accepted + an Open skill link, and invalidates skills", async () => {
    const { calls } = mockFetch({
      [LIST]: [C],
      "POST /conventions/c1/accept": {
        convention: { ...C, accepted: true },
        skill_id: "sk9",
        skill_name: "repo-conventions",
        skill_version: 2,
      },
    });
    const { qc } = await setup();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    fireEvent.click(screen.getByText("Accept as Skill"));
    expect(await screen.findByText("Accepted")).toBeInTheDocument();
    expect(writes(calls)).toEqual([{ method: "POST", path: "/conventions/c1/accept", body: undefined }]);
    expect(screen.queryByText("Accept as Skill")).not.toBeInTheDocument();
    expect(screen.getByText("Open skill").closest("a")).toHaveAttribute("href", "/skills/sk9?tab=config");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: skillKeys.all });
  });

  it("an already-accepted candidate shows the badge and no Accept button", async () => {
    mockFetch({ [LIST]: [{ ...C, accepted: true }] });
    await setup({ ...C, accepted: true });
    expect(screen.getByText("Accepted")).toBeInTheDocument();
    expect(screen.queryByText("Accept as Skill")).not.toBeInTheDocument();
    expect(screen.queryByText("Edit first")).not.toBeInTheDocument();
  });

  it("Edit first → Save PATCHes the new rule; Cancel restores the view", async () => {
    const { calls } = mockFetch({
      [LIST]: [C],
      "PATCH /conventions/c1": { ...C, rule: "Handlers return typed errors" },
    });
    await setup();
    fireEvent.click(screen.getByText("Edit first"));
    const box = screen.getByLabelText("Convention rule");
    expect(box).toHaveValue(C.rule);
    fireEvent.change(box, { target: { value: "  Handlers return typed errors " } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(screen.queryByLabelText("Convention rule")).not.toBeInTheDocument());
    expect(screen.getByText("Handlers return typed errors")).toBeInTheDocument();
    expect(writes(calls)).toEqual([{ method: "PATCH", path: "/conventions/c1", body: { rule: "Handlers return typed errors" } }]);
    expect(screen.queryByLabelText("Convention rule")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Edit first"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByLabelText("Convention rule")).not.toBeInTheDocument();
    expect(writes(calls)).toHaveLength(1);
  });

  it("Reject DELETEs the candidate and it disappears", async () => {
    const { calls } = mockFetch({ [LIST]: [C], "DELETE /conventions/c1": { ok: true } });
    await setup();
    fireEvent.click(screen.getByText("Reject"));
    await waitFor(() => expect(screen.queryByText(C.rule)).not.toBeInTheDocument());
    expect(writes(calls)).toEqual([{ method: "DELETE", path: "/conventions/c1", body: undefined }]);
  });
});
