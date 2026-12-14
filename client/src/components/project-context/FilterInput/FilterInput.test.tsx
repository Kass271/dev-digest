import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { FilterInput } from "./FilterInput";

afterEach(cleanup);

describe("FilterInput", () => {
  it("names the input by its label and shows the value", () => {
    render(<FilterInput value="docs" onChange={() => {}} aria-label="Filter documents" />);
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Filter documents" }).value).toBe("docs");
  });

  it("reports the new value, not the event", () => {
    const onChange = vi.fn();
    render(<FilterInput value="" onChange={onChange} aria-label="Filter documents" />);
    fireEvent.change(screen.getByRole("textbox", { name: "Filter documents" }), { target: { value: "spec" } });
    expect(onChange).toHaveBeenCalledWith("spec");
  });

  it("draws a decorative search icon", () => {
    const { container } = render(<FilterInput value="" onChange={() => {}} aria-label="Filter documents" />);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
