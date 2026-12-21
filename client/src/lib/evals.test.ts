import { describe, it, expect } from "vitest";
import { EVAL_LIMITS } from "@devdigest/shared";
import { EVAL_LIMITS_MIRROR } from "./evals";

describe("EVAL_LIMITS_MIRROR", () => {
  it("stays in sync with @devdigest/shared", () => {
    expect(EVAL_LIMITS_MIRROR).toEqual(EVAL_LIMITS);
  });
});
