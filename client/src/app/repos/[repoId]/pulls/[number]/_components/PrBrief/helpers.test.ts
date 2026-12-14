import { describe, it, expect } from "vitest";
import type { FindingRecord, ReviewRecord } from "@devdigest/shared";
import { headerReview } from "./helpers";

const finding = (severity: string, dismissed_at: string | null = null) =>
  ({ severity, dismissed_at }) as unknown as FindingRecord;

const review = (over: Partial<ReviewRecord>) =>
  ({ kind: "review", verdict: "approve", score: 90, findings: [], ...over }) as ReviewRecord;

describe("headerReview", () => {
  it("is null without a review, or when the newest one has no verdict", () => {
    expect(headerReview(undefined)).toBeNull();
    expect(headerReview([review({ kind: "summary" })])).toBeNull();
    expect(headerReview([review({ verdict: null }), review({})])).toBeNull();
  });

  it("takes the newest review and counts non-dismissed critical findings as blockers", () => {
    const newest = review({
      verdict: "request_changes",
      score: 61,
      findings: [finding("CRITICAL"), finding("CRITICAL", "2026-12-14"), finding("WARNING")],
    });
    expect(headerReview([review({ kind: "summary" }), newest, review({})])).toEqual({
      verdict: "request_changes",
      score: 61,
      findingsCount: 3,
      blockers: 1,
    });
  });
});
