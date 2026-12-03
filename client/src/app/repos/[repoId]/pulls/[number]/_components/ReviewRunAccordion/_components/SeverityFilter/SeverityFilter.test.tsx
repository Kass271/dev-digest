/** SeverityFilter — per-run severity counters as toggle buttons. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Severity } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/prReview.json";
import { SeverityFilter } from "./SeverityFilter";

afterEach(cleanup);

function renderFilter(active: Severity | null, onChange = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <SeverityFilter counts={{ CRITICAL: 2, WARNING: 0, SUGGESTION: 3 }} active={active} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

describe("SeverityFilter", () => {
  it("renders a toggle per non-zero severity with its count", () => {
    renderFilter(null);
    expect(screen.getByRole("group", { name: "Filter findings by severity" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2 Critical" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "3 Suggestion" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /warning/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show all" })).not.toBeInTheDocument();
  });

  it("selects a severity, and clears it when the active one is pressed again or via Show all", () => {
    const onChange = renderFilter(null);
    fireEvent.click(screen.getByRole("button", { name: "2 Critical" }));
    expect(onChange).toHaveBeenLastCalledWith("CRITICAL");
    cleanup();

    const onChange2 = renderFilter("CRITICAL");
    expect(screen.getByRole("button", { name: "2 Critical" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "2 Critical" }));
    expect(onChange2).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole("button", { name: "3 Suggestion" }));
    expect(onChange2).toHaveBeenLastCalledWith("SUGGESTION");
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(onChange2).toHaveBeenLastCalledWith(null);
  });

  it("renders nothing when the run has no (non-dismissed) findings", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <SeverityFilter counts={{ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 }} active={null} onChange={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
