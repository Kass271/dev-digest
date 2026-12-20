import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import briefMessages from "../../../../../../../../../../messages/en/brief.json";
import prReviewMessages from "../../../../../../../../../../messages/en/prReview.json";
import { ReviewFocus } from "./ReviewFocus";

afterEach(cleanup);

const wrap = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ brief: briefMessages, prReview: prReviewMessages }}>
      {ui}
    </NextIntlClientProvider>,
  );

const items = [{ file: "src/api/my file#1.ts", line: 12, reason: "live key" }];

describe("ReviewFocus", () => {
  it("links each item to its encoded deep link, with a count badge (AC-37)", () => {
    const onOpen = vi.fn();
    wrap(<ReviewFocus items={items} repoId="r1" number={482} onOpen={onOpen} />);
    const link = screen.getByRole("link", { name: "Open src/api/my file#1.ts:12 in Files changed" });
    expect(link).toHaveAttribute("href", "/repos/r1/pulls/482?tab=diff&file=src%2Fapi%2Fmy%20file%231.ts&line=12");
    expect(link).toHaveTextContent("src/api/my file#1.ts:12— live key");
    expect(link).toHaveAccessibleDescription("— live key");
    expect(screen.getByText("1")).toBeInTheDocument();
    // fireEvent returns false when the default navigation was prevented
    expect(fireEvent.click(link)).toBe(false);
    expect(onOpen).toHaveBeenCalledWith("src/api/my file#1.ts", 12);
  });

  it("leaves a modified click to the browser", () => {
    const onOpen = vi.fn();
    wrap(<ReviewFocus items={items} repoId="r1" number={482} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("link"), { metaKey: true });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("says so when there are no items (AC-46)", () => {
    wrap(<ReviewFocus items={[]} repoId="r1" number={482} onOpen={() => {}} />);
    expect(screen.getByText("No review focus items.")).toBeInTheDocument();
  });
});
