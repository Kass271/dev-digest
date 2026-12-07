import { describe, it, expect } from "vitest";
import { anchorAnnotations, annotationsForFile, barFor, type DiffAnnotation } from "./annotations";

const ann = (id: string, startLine: number, endLine: number, color: string | null = "red", path = "a.ts"): DiffAnnotation => ({
  id, path, startLine, endLine, color, label: id, render: () => null,
});

describe("annotationsForFile", () => {
  it("filters by path and keeps order", () => {
    const list = [ann("1", 1, 1), ann("2", 1, 1, "red", "b.ts"), ann("3", 2, 2)];
    expect(annotationsForFile(list, "a.ts").map((a) => a.id)).toEqual(["1", "3"]);
    expect(annotationsForFile(undefined, "a.ts")).toEqual([]);
  });
});

describe("anchorAnnotations", () => {
  const rendered = new Set([3, 4, 5]);
  it("anchors at the end line", () => {
    expect(anchorAnnotations([ann("x", 3, 5)], rendered).byLine.get(5)?.[0]?.id).toBe("x");
  });
  it("falls back to the start line", () => {
    const r = anchorAnnotations([ann("x", 4, 9)], rendered);
    expect(r.byLine.get(4)?.[0]?.id).toBe("x");
    expect(r.unanchored).toEqual([]);
  });
  it("puts the rest in unanchored", () => {
    const r = anchorAnnotations([ann("x", 20, 22)], rendered);
    expect(r.unanchored.map((a) => a.id)).toEqual(["x"]);
    expect(r.byLine.size).toBe(0);
  });
});

describe("barFor", () => {
  it("first annotation covering the line wins", () => {
    const list = [ann("hi", 3, 5, "crit"), ann("lo", 3, 5, "info")];
    expect(barFor(list, 4)).toEqual({ color: "crit", label: "hi" });
  });
  it("null colour gives no bar; other annotation may still apply", () => {
    expect(barFor([ann("d", 3, 5, null)], 4)).toBeNull();
    expect(barFor([ann("d", 3, 5, null), ann("o", 3, 5, "warn")], 4)?.color).toBe("warn");
  });
  it("no bar outside the range or without a new line number", () => {
    expect(barFor([ann("x", 3, 5)], 6)).toBeNull();
    expect(barFor([ann("x", 3, 5)], undefined)).toBeNull();
  });
});
