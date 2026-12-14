import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useContextDraft } from "./useContextDraft";

const active = vi.hoisted(() => ({ repoId: "r2" as string | null, repos: [{ id: "r1" }, { id: "r2" }] }));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => active }));

afterEach(() => {
  cleanup();
  active.repoId = "r2";
});

const render = () => renderHook((id: string) => useContextDraft(id), { initialProps: "ag1" });

describe("useContextDraft", () => {
  it("starts clean on the active repository, or the first one if that is gone", () => {
    expect(render().result.current).toMatchObject({ draft: { repoId: "r2", paths: null }, dirty: false });
    active.repoId = "gone";
    expect(render().result.current.draft.repoId).toBe("r1");
  });

  it("holds the draft and drops its paths for another target", () => {
    const { result, rerender } = render();
    act(() => result.current.onDraftChange({ repoId: "r1", paths: ["a.md"] }));
    expect(result.current).toMatchObject({ draft: { repoId: "r1", paths: ["a.md"] }, dirty: true });
    rerender("ag2");
    expect(result.current).toMatchObject({ draft: { repoId: "r1", paths: null }, dirty: false });
  });
});
