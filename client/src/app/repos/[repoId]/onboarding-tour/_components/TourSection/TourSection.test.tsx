import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithIntl } from "../../intl.test-utils";
import { TourSection } from "./TourSection";

afterEach(cleanup);

describe("TourSection", () => {
  it("toggles its body from a native, focusable button (AC-21)", () => {
    renderWithIntl(
      <TourSection id="critical_paths" icon="Activity" title="Critical paths">
        <p>body text</p>
      </TourSection>,
    );
    const toggle = screen.getByRole("button", { name: "Critical paths" });
    // A native type="button" gets Enter/Space activation (a click) from the browser.
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle).toHaveAttribute("type", "button");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("body text")).toBeVisible();

    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("body text")).not.toBeVisible();
    expect(toggle).toHaveFocus();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("body text")).toBeVisible();
  });
});
