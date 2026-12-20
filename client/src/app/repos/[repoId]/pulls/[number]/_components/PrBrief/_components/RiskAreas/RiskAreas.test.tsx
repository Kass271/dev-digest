import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import briefMessages from "../../../../../../../../../../messages/en/brief.json";
import prReviewMessages from "../../../../../../../../../../messages/en/prReview.json";
import type { Risk } from "@devdigest/shared";
import { RiskAreas } from "./RiskAreas";

afterEach(cleanup);

const wrap = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ brief: briefMessages, prReview: prReviewMessages }}>
      {ui}
    </NextIntlClientProvider>,
  );

const risk: Risk = {
  kind: "security",
  title: "Auth surface touched",
  explanation: "Token bucket keyed by IP",
  severity: "high",
  file_refs: ["src/middleware/ratelimit.ts:12-18", "src/config.ts"],
};

describe("RiskAreas", () => {
  it("shows the title, first ref and a severity-coloured icon (AC-32)", () => {
    const { container } = wrap(<RiskAreas risks={[risk]} onOpen={() => {}} />);
    expect(screen.getByRole("button", { name: /^Auth surface touched/ })).toHaveTextContent(
      "src/middleware/ratelimit.ts:12-18",
    );
    expect(container.querySelector('li svg')).toHaveStyle({ color: "var(--crit)" });
    expect(screen.queryByText("Token bucket keyed by IP")).not.toBeInTheDocument();
  });

  it("expands the explanation and all refs from a native button (AC-42)", () => {
    wrap(<RiskAreas risks={[risk]} onOpen={() => {}} />);
    const toggle = screen.getByRole("button", { name: "Why this is a risk: Auth surface touched" });
    expect(toggle.tagName).toBe("BUTTON"); // Enter activates a native button
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Token bucket keyed by IP")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "src/config.ts" })).toBeInTheDocument();
  });

  it("opens the file and line of the activated risk or ref (AC-43)", () => {
    const onOpen = vi.fn();
    wrap(<RiskAreas risks={[risk]} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: /^Auth surface touched/ }));
    expect(onOpen).toHaveBeenLastCalledWith("src/middleware/ratelimit.ts", 12);
    fireEvent.click(screen.getByRole("button", { name: "Why this is a risk: Auth surface touched" }));
    fireEvent.click(screen.getByRole("button", { name: "src/config.ts" }));
    expect(onOpen).toHaveBeenLastCalledWith("src/config.ts", undefined);
  });

  it("renders a repeated ref once", () => {
    wrap(<RiskAreas risks={[{ ...risk, file_refs: ["src/config.ts", "src/config.ts"] }]} onOpen={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Why this is a risk: Auth surface touched" }));
    expect(screen.getAllByRole("button", { name: "src/config.ts" })).toHaveLength(1);
  });

  it("says so when there are no risks (AC-46)", () => {
    wrap(<RiskAreas risks={[]} onOpen={() => {}} />);
    expect(screen.getByText("No notable risks flagged.")).toBeInTheDocument();
  });

  it("renders model text as text, not markup", () => {
    const { container } = wrap(<RiskAreas risks={[{ ...risk, title: "<img src=x>" }]} onOpen={() => {}} />);
    expect(screen.getByText("<img src=x>")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });
});
