/**
 * Pure substring-scoring math on fixed strings — no model.
 *   pnpm vitest run src/scoring/pattern-match.test.ts
 */

import { describe, expect, test } from "vitest";
import { groundingScore, patternMatch } from "./pattern-match.js";

describe("groundingScore", () => {
  test("all required present and nothing forbidden scores 1", () => {
    expect(groundingScore("vi.useFakeTimers()", ["vi.useFakeTimers"], ["toMatchSnapshot"])).toBe(1);
  });

  test("a missing required substring lowers the score to the covered fraction", () => {
    expect(groundingScore("a", ["a", "b"], [])).toBe(0.5);
  });

  test("any forbidden substring forces 0 even when all required are present", () => {
    expect(groundingScore("vi.useFakeTimers(); expect(x).toMatchSnapshot()", ["vi.useFakeTimers"], ["toMatchSnapshot"])).toBe(0);
  });

  test("matching is case-insensitive for required and forbidden", () => {
    expect(groundingScore("TOMATCHSNAPSHOT", [], ["toMatchSnapshot"])).toBe(0);
    expect(groundingScore("VI.USEFAKETIMERS", ["vi.useFakeTimers"])).toBe(1);
  });

  test("empty required and forbidden lists score 1 and stay compatible with patternMatch", () => {
    expect(groundingScore("anything")).toBe(1);
    expect(groundingScore("abc", ["a", "z"])).toBe(patternMatch("abc", ["a", "z"]));
  });
});
