import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ProjectContextAttachments, ProjectDocument } from "@devdigest/shared";
import { makeQueryClient, mockFetch, reply } from "../../../test/render";
import type { ContextDraft } from "../useContextDraft";
import { useContextSelection } from "./useContextSelection";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const doc = (path: string, chars: number): ProjectDocument => ({ path, chars, source: "docs", used_by_agents: 0 });
const DOCS = [doc("docs/a.md", 400), doc("docs/b.md", 400), doc("docs/huge.md", 60_001)];
const ATTACHMENTS = {
  commit_sha: "abc1234",
  agents: [{ agent_id: "ag1", paths: ["docs/b.md"], missing_paths: [], effective_chars: 0, effective_count: 1 }],
  skills: [],
} as ProjectContextAttachments;
const SAVE = "PUT /repos/r1/context/attachments/agents/ag1";

function run(save: unknown = {}) {
  const fetch = mockFetch({ [SAVE]: save });
  const qc = makeQueryClient();
  const hook = renderHook(
    () => {
      const [draft, onDraftChange] = React.useState<ContextDraft>({ repoId: "r1", paths: null });
      const selection = useContextSelection({
        mode: "agent",
        targetId: "ag1",
        draft,
        onDraftChange,
        skill: undefined,
        effectiveSkillIds: [],
        docs: DOCS,
        attachments: ATTACHMENTS,
      });
      return { draft, ...selection };
    },
    { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> },
  );
  return { ...fetch, result: hook.result };
}

describe("useContextSelection", () => {
  it("drafts a sorted selection and drops the draft when it matches the saved one", () => {
    const { result } = run();
    expect(result.current.selected).toEqual(["docs/b.md"]);
    expect(result.current.canSave).toBe(false);
    act(() => result.current.toggle("docs/a.md"));
    expect(result.current.draft.paths).toEqual(["docs/a.md", "docs/b.md"]);
    expect(result.current.canSave).toBe(true);
    act(() => result.current.toggle("docs/a.md"));
    expect(result.current.draft.paths).toBeNull();
  });

  it("blocks saving over the limit, and cancel drops the draft", () => {
    const { result } = run();
    act(() => result.current.toggle("docs/huge.md"));
    expect(result.current.over).toBe(true);
    expect(result.current.canSave).toBe(false);
    act(() => result.current.cancel());
    expect(result.current.draft.paths).toBeNull();
  });

  it("saves the draft, then clears it", async () => {
    const { result, calls } = run({ agent_id: "ag1", paths: [], missing_paths: [], effective_chars: 0, effective_count: 0 });
    act(() => result.current.toggle("docs/a.md"));
    await act(async () => expect(await result.current.submit()).toBe(true));
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ paths: ["docs/a.md", "docs/b.md"] });
    expect(result.current.draft.paths).toBeNull();
  });

  it("keeps the draft and exposes the error when saving fails", async () => {
    const { result } = run(reply(500, { error: { code: "internal", message: "boom" } }));
    act(() => result.current.toggle("docs/a.md"));
    await act(async () => expect(await result.current.submit()).toBe(false));
    await waitFor(() => expect(result.current.saveError).toBeTruthy());
    expect(result.current.draft.paths).toEqual(["docs/a.md", "docs/b.md"]);
  });
});
