import { describe, it, expect } from "vitest";
import { indexedAt, shortSha, totalTokens } from "./helpers";

const doc = (chars: number | null) => ({ path: "a.md", chars, source: null, used_by_agents: 0 });

describe("ProjectContextView helpers", () => {
  it("rounds the total once, over the summed characters", () => {
    expect(totalTokens([doc(4001), doc(2000), doc(null)])).toBe(1501);
    expect(totalTokens([])).toBe(0);
  });

  it("omits the index time when there is no index state", () => {
    expect(indexedAt(undefined)).toBeNull();
    expect(indexedAt(new Date(0).toISOString())).toBeNull();
    expect(indexedAt("2026-12-13T10:00:00.000Z")?.toISOString()).toBe("2026-12-13T10:00:00.000Z");
  });

  it("shortens the commit SHA", () => {
    expect(shortSha("abc1234def")).toBe("abc1234");
    expect(shortSha(null)).toBe("");
  });
});
