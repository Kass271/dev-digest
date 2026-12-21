import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { act } from "react";
import { TrendChart } from "./TrendChart";
import { renderEval } from "../test-utils";
import type { EvalTrendPoint } from "@devdigest/shared";

afterEach(cleanup);

const pt = (v: number, ds: string, day: number, over: Partial<EvalTrendPoint> = {}): EvalTrendPoint => ({
  run_id: `r${v}`,
  ran_at: `2026-05-${10 + day}T09:00:00.000Z`,
  agent_version: v,
  model: "gpt-4.1",
  dataset_version: ds,
  trials: 20,
  recall: 0.7 + v / 100,
  precision: 0.9,
  citation_accuracy: 0.95,
  pass_rate: 0.8,
  invalid_citations: 1,
  cost_usd: 0.23,
  ...over,
});

describe("TrendChart", () => {
  it("draws 3 points per series, warns on mixed sets and shows a tooltip on focus", () => {
    const { container } = renderEval(<TrendChart points={[pt(5, "ds-a", 1), pt(6, "ds-a", 2), pt(7, "ds-b", 3)]} />);
    expect(screen.getByText("These runs used 2 different case sets — compare points only within one set")).toBeInTheDocument();
    const dots = container.querySelectorAll("circle[tabindex='0']");
    expect(dots).toHaveLength(9);
    // two dataset segments per metric => 6 <Line> series paths at most; the break means >3 line groups
    expect(container.querySelectorAll(".recharts-line").length).toBe(6);
    const v7 = screen.getByRole("img", { name: /^Recall 77%, v7/ });
    act(() => v7.focus());
    const status = screen.getByRole("status");
    expect(within(status).getByText("v7 · gpt-4.1 · ds-b… · $0.23 · 20 trials")).toBeInTheDocument();
    expect(status).toHaveTextContent("Recall 77% · Precision 90% · Citation 95%");
  });

  it("has a text summary and no warning for one set", () => {
    renderEval(<TrendChart points={[pt(5, "ds-a", 1), pt(6, "ds-a", 2)]} />);
    expect(screen.getByText(/2 runs, v5 to v6\. Latest: recall 76%/)).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("shows the empty text for 0 points and a single dot per series for 1", () => {
    renderEval(<TrendChart points={[]} />);
    expect(screen.getByText("No completed runs in this range yet.")).toBeInTheDocument();
    cleanup();
    const { container } = renderEval(<TrendChart points={[pt(5, "ds-a", 1)]} />);
    expect(container.querySelectorAll("circle[tabindex='0']")).toHaveLength(3);
  });
});
