import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { MetricCards } from "./MetricCards";
import { renderEval, summary } from "../test-utils";

afterEach(cleanup);

describe("MetricCards", () => {
  it("shows values, deltas and the invalid citation count", () => {
    renderEval(<MetricCards current={summary()} delta={{ recall: 0.04, precision: -0.02, citation_accuracy: 0.01 }} />);
    expect(screen.getByText("82%")).toBeInTheDocument();
    expect(screen.getByText("▲4pt")).toBeInTheDocument();
    expect(screen.getByText("▼2pt")).toBeInTheDocument();
    expect(screen.getByText("▲1pt")).toBeInTheDocument();
    expect(screen.getByText("1 invalid citation")).toBeInTheDocument();
  });
  it("hides every delta when they are null", () => {
    renderEval(<MetricCards current={summary()} delta={{ recall: null, precision: null, citation_accuracy: null }} />);
    expect(screen.getByText("91%")).toBeInTheDocument();
    expect(screen.queryByText(/[▲▼]/)).toBeNull();
  });
  it("shows a dash with a reason when there is no run", () => {
    renderEval(<MetricCards current={null} delta={{ recall: null, precision: null, citation_accuracy: null }} />);
    expect(screen.getAllByLabelText("No runs yet")).toHaveLength(3);
  });
});
