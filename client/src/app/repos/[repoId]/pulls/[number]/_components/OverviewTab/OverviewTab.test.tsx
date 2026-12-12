import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/prReview.json";
import { OverviewTab } from "./OverviewTab";

vi.mock("../BlastRadiusPanel", () => ({
  BlastRadiusPanel: ({ prId }: { prId: string }) => <div data-testid="blast-panel">{prId}</div>,
}));

vi.mock("../IntentPanel", () => ({
  IntentPanel: ({ prId }: { prId: string }) => <div data-testid="intent-panel">{prId}</div>,
}));

afterEach(cleanup);

function renderTab(prBody: string | null) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <OverviewTab prId="p1" prBody={prBody} repoFullName="o/r" headSha="abc" />
    </NextIntlClientProvider>,
  );
}

describe("OverviewTab", () => {
  it("renders the intent panel above the description", () => {
    renderTab("Adds a limiter.");
    expect(screen.getByTestId("intent-panel")).toHaveTextContent("p1");
    expect(screen.getByTestId("blast-panel")).toHaveTextContent("p1");
    expect(screen.getByText("Description")).toBeInTheDocument();
    expect(screen.getByText("Adds a limiter.")).toBeInTheDocument();
  });

  it("omits the description section when the PR has no body, keeps the panel", () => {
    renderTab(null);
    expect(screen.getByTestId("intent-panel")).toBeInTheDocument();
    expect(screen.queryByText("Description")).not.toBeInTheDocument();
  });
});
