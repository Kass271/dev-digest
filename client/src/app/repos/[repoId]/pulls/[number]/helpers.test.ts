import { describe, it, expect } from "vitest";
import type { FindingRecord, ReviewRecord } from "@devdigest/shared";
import { countBlockers, latestReview } from "./helpers";

const review = (id: string, kind: "summary" | "review") => ({ id, kind, findings: [] }) as unknown as ReviewRecord;
const finding = (severity: string, dismissed_at: string | null = null) =>
  ({ severity, dismissed_at }) as unknown as FindingRecord;

describe("latestReview", () => {
  it("skips summaries and older reviews", () => {
    expect(latestReview([review("s", "summary"), review("new", "review"), review("old", "review")])?.id).toBe("new");
  });
  it("undefined without a review", () => {
    expect(latestReview([review("s", "summary")])).toBeUndefined();
    expect(latestReview(undefined)).toBeUndefined();
  });
});

describe("countBlockers", () => {
  it("counts only non-dismissed critical findings", () => {
    expect(countBlockers([finding("CRITICAL"), finding("CRITICAL", "2026-12-14"), finding("WARNING")])).toBe(1);
    expect(countBlockers([])).toBe(0);
  });
});
