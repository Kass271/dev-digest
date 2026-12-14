import { describe, it, expect } from "vitest";
import type { ProjectDocument } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { fmt } from "@/lib/project-context";
import {
  agentEffective,
  errorMessage,
  filterDocs,
  moveBy,
  movePath,
  orderRows,
  overLimit,
  samePathOrder,
  selectionSize,
} from "./helpers";

const doc = (path: string, chars: number | null = 100): ProjectDocument => ({
  path,
  chars,
  source: null,
  used_by_agents: 0,
});

describe("project-context helpers", () => {
  it("filters by a case-insensitive substring of the path (AC-9)", () => {
    const docs = [doc("docs/Spec-A.md"), doc("docs/b.md"), doc("SPEC.md")];
    expect(filterDocs(docs, "spec").map((d) => d.path)).toEqual(["docs/Spec-A.md", "SPEC.md"]);
  });

  it("orders checked rows first in selection order, then by path, and keeps missing paths", () => {
    const rows = orderRows([doc("b.md"), doc("a.md"), doc("c.md")], ["gone.md", "b.md"], ["c.md", "gone.md"]);
    expect(rows.map((r) => [r.path, r.doc != null])).toEqual([
      ["c.md", true],
      ["gone.md", false],
      ["a.md", true],
      ["b.md", true],
    ]);
  });

  it("moves a path to a position, ignoring unknown paths and the ends", () => {
    const order = ["a.md", "b.md", "c.md"];
    expect(movePath(order, "c.md", 0)).toEqual(["c.md", "a.md", "b.md"]);
    expect(movePath(order, "a.md", 2)).toEqual(["b.md", "c.md", "a.md"]);
    expect(movePath(order, "gone.md", 0)).toEqual(order);
    expect(movePath(order, "a.md", -1)).toEqual(order);
    expect(moveBy(order, "c.md", -1)).toEqual(["a.md", "c.md", "b.md"]);
    expect(moveBy(order, "c.md", 1)).toEqual(order);
    expect(moveBy(order, "a.md", -1)).toEqual(order);
  });

  it("treats a different order as a different selection", () => {
    expect(samePathOrder(["a.md", "b.md"], ["a.md", "b.md"])).toBe(true);
    expect(samePathOrder(["a.md", "b.md"], ["b.md", "a.md"])).toBe(false);
    expect(samePathOrder(["a.md"], ["a.md", "b.md"])).toBe(false);
  });

  it("sums current documents only and flags unreadable ones (AC-10)", () => {
    const docs = [doc("a.md", 4001), doc("b.md", 2000), doc("big.md", null)];
    expect(selectionSize(["a.md", "b.md", "gone.md"], docs)).toEqual({ chars: 6001, tokens: 1501, unreadable: false });
    expect(selectionSize(["big.md"], docs).unreadable).toBe(true);
  });

  it("counts a document shared by the agent and a skill once (AC-11)", () => {
    const rows = [
      { skill_id: "s1", paths: ["a.md", "c.md"], missing_paths: [], chars: 0 },
      { skill_id: "off", paths: ["d.md"], missing_paths: [], chars: 0 },
    ];
    expect(agentEffective(["a.md"], ["s1"], rows)).toEqual(["a.md", "c.md"]);
  });

  it("is over above 60,000 chars or with an unreadable document (AC-12)", () => {
    expect(overLimit(60_000, false)).toBe(false);
    expect(overLimit(60_001, false)).toBe(true);
    expect(overLimit(0, true)).toBe(true);
  });

  const apiError = (code?: string, details?: unknown) => new ApiError("x", 422, code, details);
  const budget = { chars: fmt(60_001), limit: fmt(60_000) };

  it.each([
    ["a non-API error", new Error("offline"), { key: "fb" }],
    ["an API error without a code", apiError(), { key: "fb" }],
    ["an unmapped code", apiError("internal"), { key: "fb" }],
    ["not_found", apiError("not_found"), { key: "errors.notFound" }],
    ["repo_not_cloned", apiError("repo_not_cloned"), { key: "errors.notCloned" }],
    ["document_not_found", apiError("document_not_found"), { key: "errors.documentNotFound" }],
    ["invalid_path", apiError("invalid_path"), { key: "errors.invalidPath" }],
    ["duplicate_paths", apiError("duplicate_paths"), { key: "errors.duplicate" }],
    [
      "unknown_document",
      apiError("unknown_document", { paths: ["a.md", "b.md"] }),
      { key: "errors.unknownDocument", values: { count: 2 } },
    ],
    [
      "unknown_document without details",
      apiError("unknown_document"),
      { key: "errors.unknownDocument", values: { count: 1 } },
    ],
    [
      "document_unreadable",
      apiError("document_unreadable", { path: "big.md" }),
      { key: "errors.unreadable", values: { path: "big.md" } },
    ],
    [
      "document_unreadable without details",
      apiError("document_unreadable"),
      { key: "errors.unreadable", values: { path: "" } },
    ],
    [
      "context_budget_exceeded for an agent",
      apiError("context_budget_exceeded", { agent_name: "sec", chars: 60_001, limit: 60_000 }),
      { key: "errors.overBudget", values: { ...budget, agent_name: "sec" } },
    ],
    [
      "context_budget_exceeded for the selection itself",
      apiError("context_budget_exceeded", { agent_name: null, chars: 60_001, limit: 60_000 }),
      { key: "errors.overBudgetOwn", values: budget },
    ],
  ])("maps %s to its message", (_name, error, expected) => {
    expect(errorMessage(error, "fb")).toEqual(expected);
  });
});
