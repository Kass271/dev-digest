import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { render } from "@testing-library/react";
import { Sparkline } from "./Sparkline";

afterEach(cleanup);

describe("Sparkline", () => {
  it("breaks the line at null values", () => {
    const { container } = render(<Sparkline values={[0.5, 0.6, null, 0.7, 0.8]} />);
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
  });
  it("is decorative without a label and named with one", () => {
    const { container, rerender } = render(<Sparkline values={[0.5]} />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    rerender(<Sparkline values={[0.5]} label="Recall" />);
    expect(screen.getByRole("img", { name: "Recall" })).toBeInTheDocument();
  });
});
