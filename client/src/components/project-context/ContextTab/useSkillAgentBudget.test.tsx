import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { renderHook, cleanup, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ProjectContextAttachments, ProjectDocument, SkillDetail } from "@devdigest/shared";
import { makeQueryClient, mockFetch } from "../../../test/render";
import { useSkillAgentBudget } from "./useSkillAgentBudget";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const doc = (path: string, chars: number): ProjectDocument => ({ path, chars, source: "docs", used_by_agents: 0 });
const DOCS = [doc("docs/draft.md", 1000), doc("docs/own.md", 30_000), doc("docs/other.md", 29_001), doc("docs/off.md", 50_000)];

const SKILL = { id: "s1", enabled: true, used_by: [{ agent_id: "a1", name: "security-agent" }] } as SkillDetail;

const skillRow = (skill_id: string, paths: string[]) => ({ skill_id, paths, missing_paths: [], chars: 0 });
const ATTACHMENTS = {
  commit_sha: "abc1234",
  agents: [{ agent_id: "a1", paths: ["docs/own.md"], missing_paths: [], effective_chars: 0, effective_count: 1 }],
  // The edited skill's saved paths are replaced by the draft, so they must not count.
  skills: [skillRow("s1", ["docs/off.md"]), skillRow("s2", ["docs/other.md"]), skillRow("s3", ["docs/off.md"])],
} as ProjectContextAttachments;

async function run(selected: string[], skill: SkillDetail | null = SKILL) {
  mockFetch({
    "GET /skills": [
      { id: "s1", enabled: true },
      { id: "s2", enabled: true },
      { id: "s3", enabled: false },
    ],
    "GET /agents/a1/skills": [{ skill_id: "s1" }, { skill_id: "s2" }, { skill_id: "s3" }],
  });
  const qc = makeQueryClient();
  const { result } = renderHook(() => useSkillAgentBudget(skill ?? undefined, selected, DOCS, ATTACHMENTS), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

describe("useSkillAgentBudget", () => {
  it("names the agent whose own + other enabled skills + draft exceed the limit", async () => {
    const result = await run(["docs/draft.md"]);
    expect(result.current.over).toEqual({ name: "security-agent", chars: 60_001 });
  });

  it("passes at or under the limit, ignoring disabled skills and the skill's saved paths", async () => {
    const result = await run([]);
    expect(result.current.over).toBeNull();
  });

  it("checks no agent for a disabled skill, as the server does", async () => {
    const result = await run(["docs/draft.md"], { ...SKILL, enabled: false });
    expect(result.current).toEqual({ loading: false, over: null });
  });

  it("checks nothing without a skill (agent mode)", async () => {
    const result = await run(["docs/draft.md"], null);
    expect(result.current).toEqual({ loading: false, over: null });
  });
});
