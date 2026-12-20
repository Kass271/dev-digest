import { describe, it, expect } from "vitest";
import { BRIEF_LIMITS, PrBriefResponse, RiskSeverity } from "@devdigest/shared";
import { ApiError } from "./api";
import {
  BRIEF_FILE_REFS_MAX,
  BRIEF_FOCUS_MAX,
  BRIEF_NAV_MESSAGE_MS,
  BRIEF_POLL_MS,
  BRIEF_RISKS_MAX,
  SEVERITY_COLOR,
  briefDeepLink,
  briefErrorKey,
  parseFileRef,
  parseLineParam,
  riskKindIcon,
} from "./brief";

describe("brief mirrors", () => {
  it("stay in sync with @devdigest/shared BRIEF_LIMITS", () => {
    expect({
      POLL_MS: BRIEF_POLL_MS,
      NAV_MESSAGE_MS: BRIEF_NAV_MESSAGE_MS,
      RISKS_MAX: BRIEF_RISKS_MAX,
      FOCUS_MAX: BRIEF_FOCUS_MAX,
      FILE_REFS_MAX: BRIEF_FILE_REFS_MAX,
    }).toEqual({
      POLL_MS: BRIEF_LIMITS.POLL_MS,
      NAV_MESSAGE_MS: BRIEF_LIMITS.NAV_MESSAGE_MS,
      RISKS_MAX: BRIEF_LIMITS.RISKS_MAX,
      FOCUS_MAX: BRIEF_LIMITS.FOCUS_MAX,
      FILE_REFS_MAX: BRIEF_LIMITS.FILE_REFS_MAX,
    });
    expect(Object.keys(SEVERITY_COLOR).sort()).toEqual([...RiskSeverity.options].sort());
  });
});

describe("client PrBriefResponse contract (AC-19)", () => {
  const brief = {
    intent: null,
    blast: null,
    risks: { risks: [] },
    history: { history: [] },
    summary: "Adds a Redis rate limiter.",
    review_focus: [{ file: "src/config.ts", line: 12, reason: "live key" }],
    head_sha: "abc123",
    generated_at: "2026-12-14T00:00:00.000Z",
    provider: "openai",
    model: "gpt-4.1",
    tokens_in: null,
    tokens_out: null,
    cost_usd: null,
    missing_inputs: ["intent"],
    inputs: {
      input_tokens: 100,
      files_total: 1,
      files_stored: 1,
      files_listed: 1,
      linked_issue: null,
      specs: [],
      dropped: { risks: 0, review_focus: 0, file_refs: 0 },
    },
  };

  it("accepts the new fields and rejects a brief without a summary", () => {
    expect(PrBriefResponse.safeParse({ brief, stale: false, generating: false }).success).toBe(true);
    const { summary: _summary, ...rest } = brief;
    expect(PrBriefResponse.safeParse({ brief: rest, stale: false, generating: false }).success).toBe(false);
  });
});

describe("briefDeepLink", () => {
  it("encodes the path (AC-37)", () => {
    expect(briefDeepLink("r1", 482, "src/api/my file#1.ts", 12)).toBe(
      "/repos/r1/pulls/482?tab=diff&file=src%2Fapi%2Fmy%20file%231.ts&line=12",
    );
  });

  it("leaves line out when there is none", () => {
    expect(briefDeepLink("r1", "482", "a.ts")).toBe("/repos/r1/pulls/482?tab=diff&file=a.ts");
  });
});

describe("parseFileRef / parseLineParam", () => {
  it("splits path, line and range", () => {
    expect(parseFileRef("src/a.ts")).toEqual({ file: "src/a.ts" });
    expect(parseFileRef("src/a.ts:12")).toEqual({ file: "src/a.ts", line: 12 });
    expect(parseFileRef("src/a.ts:12-18")).toEqual({ file: "src/a.ts", line: 12 });
  });

  it("accepts only positive integers", () => {
    expect(parseLineParam("46")).toBe(46);
    for (const raw of [null, "", "0", "-1", "1.5", "abc", "1e3", "99999999999999999999"]) {
      expect(parseLineParam(raw)).toBeUndefined();
    }
  });
});

describe("riskKindIcon", () => {
  it("maps known kinds and falls back", () => {
    expect(riskKindIcon("security")).toBe("Shield");
    expect(riskKindIcon("config")).toBe("AlertTriangle");
    expect(riskKindIcon("constructor")).toBe("AlertTriangle");
  });
});

describe("briefErrorKey", () => {
  const err = (status: number, code?: string) => new ApiError("x", status, code);

  it("maps the §9.2 errors", () => {
    expect(briefErrorKey(err(404, "not_found"))).toBe("errors.notFound");
    expect(briefErrorKey(err(409, "brief_in_progress"), "generate")).toBeNull();
    expect(briefErrorKey(err(409, "brief_no_files"), "generate")).toBe("errors.noFiles");
    expect(briefErrorKey(err(429), "generate")).toBe("errors.rateLimited");
    expect(briefErrorKey(err(500, "config_error"), "generate")).toBe("errors.missingKey");
    expect(briefErrorKey(err(502, "brief_generation_failed"), "generate")).toBe("errors.generationFailed");
  });

  it("falls back by source", () => {
    expect(briefErrorKey(err(500))).toBe("errors.loadFailed");
    expect(briefErrorKey(new Error("network"))).toBe("errors.loadFailed");
    expect(briefErrorKey(err(0), "generate")).toBe("errors.generationFailed");
  });
});
