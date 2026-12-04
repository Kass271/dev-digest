import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Agent, Skill } from "@devdigest/shared";
import { renderWithProviders, makeQueryClient, mockFetch, reply, type FetchCall } from "../../../../../../../test/render";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { SkillsTab } from "./SkillsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "x",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 4,
};

const sk = (id: string, o: Partial<Skill> = {}): Skill => ({
  id,
  name: `skill-${id}`,
  description: "",
  type: "rubric",
  source: "manual",
  body: "x".repeat(400),
  enabled: true,
  version: 1,
  needs_vetting: false,
  ...o,
});

const SKILLS = [sk("a"), sk("b"), sk("c", { enabled: false })];
const link = (skill_id: string, order: number) => ({ agent_id: "ag1", skill_id, order });

function setup(opts: { skills?: Skill[]; links?: ReturnType<typeof link>[]; agent?: Agent } = {}) {
  const fetch = mockFetch({
    "GET /skills": opts.skills ?? SKILLS,
    "GET /agents/ag1/skills": opts.links ?? [link("b", 0)],
    "POST /agents/ag1/skills": (c: FetchCall) => (c.body as { skill_ids: string[] }).skill_ids.map((id, i) => link(id, i)),
    "GET /agents/ag1": { ...AGENT, version: 5 },
  });
  renderWithProviders(<SkillsTab agent={opts.agent ?? AGENT} />);
  return fetch;
}

const row = (id: string) => screen.getByTestId(`agent-skill-${id}`);
const check = (id: string) => fireEvent.click(screen.getByRole("checkbox", { name: `Attach skill-${id}` }));
const saveBtn = () => screen.getByText("Save skills").closest("button")!;

describe("Agent SkillsTab", () => {
  it("shows the N of M count and lists attached skills first", async () => {
    setup();
    expect(await screen.findByText("1 of 3 enabled")).toBeInTheDocument();
    const ids = screen.getAllByTestId(/agent-skill-/).map((r) => r.dataset.testid);
    expect(ids).toEqual(["agent-skill-b", "agent-skill-a", "agent-skill-c"]);
    expect(screen.getByText("disabled, skipped at run time")).toBeInTheDocument();
  });

  it("each attach checkbox has an accessible name", async () => {
    setup();
    await screen.findByText("1 of 3 enabled");
    expect(screen.getByRole("checkbox", { name: "Attach skill-a" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("checkbox", { name: "Attach skill-b" })).toHaveAttribute("aria-checked", "true");
  });

  it("attach, reorder with buttons and detach give the right skill_ids, no duplicates", async () => {
    const { calls } = setup();
    await screen.findByText("1 of 3 enabled");
    check("a"); // attach → [b, a]
    check("c"); // attach → [b, a, c]
    fireEvent.click(screen.getByLabelText("Move skill-a up")); // → [a, b, c]
    check("b"); // detach → [a, c]
    check("b"); // re-attach → [a, c, b]
    fireEvent.click(screen.getByLabelText("Move skill-b up")); // → [a, b, c]
    expect(screen.getByText("3 of 3 enabled")).toBeInTheDocument();
    fireEvent.click(saveBtn());
    await waitFor(() => expect(calls.find((c) => c.method === "POST")).toBeTruthy());
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ skill_ids: ["a", "b", "c"] });
    expect(await screen.findByText("Skills saved (agent v5)")).toBeInTheDocument();
  });

  it("still invalidates the agent cache when re-reading the agent fails after a successful save", async () => {
    const { calls } = mockFetch({
      "GET /skills": SKILLS,
      "GET /agents/ag1/skills": [link("b", 0)],
      "POST /agents/ag1/skills": (c: FetchCall) => (c.body as { skill_ids: string[] }).skill_ids.map((id, i) => link(id, i)),
      "GET /agents/ag1": reply(500, { error: { code: "internal", message: "boom" } }),
    });
    const qc = makeQueryClient();
    qc.setQueryData(["agent", "ag1"], AGENT);
    renderWithProviders(<SkillsTab agent={AGENT} />, qc);
    await screen.findByText("1 of 3 enabled");
    check("a");
    fireEvent.click(saveBtn());
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === "/agents/ag1")).toBe(true));
    await waitFor(() => expect(qc.getQueryState(["agent", "ag1"])?.isInvalidated).toBe(true));
  });

  it("reorders by native drag and drop", async () => {
    const { calls } = setup({ links: [link("a", 0), link("b", 1)] });
    await screen.findByText("2 of 3 enabled");
    fireEvent.dragStart(row("b"));
    fireEvent.dragOver(row("a"));
    fireEvent.drop(row("a"));
    fireEvent.click(saveBtn());
    await waitFor(() => expect(calls.find((c) => c.method === "POST")).toBeTruthy());
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ skill_ids: ["b", "a"] });
  });

  it("budget footer shows the token estimate of enabled checked skills", async () => {
    setup({ links: [link("a", 0), link("c", 1)] });
    await screen.findByText("2 of 3 enabled");
    // c is disabled → only a counts: 400 chars ≈ 100 tokens
    expect(screen.getByTestId("skills-budget")).toHaveTextContent(
      "~100 tokens of skills per model call (1 of 12 skills, 400 / 40,000 chars)",
    );
    expect(screen.getByTestId("skills-budget")).not.toHaveTextContent("map-reduce");
  });

  it("adds the map-reduce note for map-reduce / auto agents", async () => {
    setup({ agent: { ...AGENT, strategy: "auto" } });
    await screen.findByText("1 of 3 enabled");
    expect(screen.getByTestId("skills-budget")).toHaveTextContent("× one call per changed file in map-reduce");
  });

  it("warns above 40,000 chars", async () => {
    setup({ skills: [sk("a", { body: "x".repeat(30_000) }), sk("b", { body: "y".repeat(10_001) })], links: [link("a", 0), link("b", 1)] });
    await screen.findByText("2 of 2 enabled");
    expect(screen.getByText(/the last skills will be skipped at run time/)).toBeInTheDocument();
  });

  it("disables Save above 12 skills", async () => {
    const many = Array.from({ length: 13 }, (_, i) => sk(`s${i}`, { body: "x" }));
    setup({ skills: many, links: many.slice(0, 12).map((s2, i) => link(s2.id, i)) });
    await screen.findByText("12 of 13 enabled");
    check("s12");
    expect(screen.getByText("13 of 13 enabled")).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
    expect(screen.getByText(/at most 12 skills/)).toBeInTheDocument();
  });

  it("filters skills by name", async () => {
    setup();
    await screen.findByText("1 of 3 enabled");
    fireEvent.change(screen.getByLabelText("Filter skills…"), { target: { value: "skill-a" } });
    expect(screen.getAllByTestId(/agent-skill-/)).toHaveLength(1);
  });
});
