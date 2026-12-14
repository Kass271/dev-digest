import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import briefMessages from "../../../../../../../../../../messages/en/brief.json";
import prReviewMessages from "../../../../../../../../../../messages/en/prReview.json";
import { BriefHeader } from "./BriefHeader";

afterEach(cleanup);

const wrap = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ brief: briefMessages, prReview: prReviewMessages }}>
      {ui}
    </NextIntlClientProvider>,
  );

describe("BriefHeader", () => {
  it("shows the summary and a regenerate button when there is no review", () => {
    const onRegenerate = vi.fn();
    wrap(<BriefHeader summary="Adds a limiter." review={null} onRegenerate={onRegenerate} />);
    expect(screen.getByText("Adds a limiter.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Regenerate brief" }));
    expect(onRegenerate).toHaveBeenCalledTimes(1);
  });

  it("shows the latest verdict, counts and score around the summary (AC-41)", () => {
    wrap(
      <BriefHeader
        summary="Adds a limiter."
        review={{ verdict: "request_changes", score: 61, findingsCount: 6, blockers: 2 }}
        onRegenerate={() => {}}
      />,
    );
    expect(screen.getByText("Request changes")).toBeInTheDocument();
    expect(screen.getByText(/6 findings · 2 blockers/)).toBeInTheDocument();
    expect(screen.getByText("61")).toBeInTheDocument();
    expect(screen.getByText("Adds a limiter.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate brief" })).toBeInTheDocument();
  });
});
