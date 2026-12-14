import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/prReview.json";
import { OverviewTab } from "./OverviewTab";

vi.mock("../PrBrief", () => ({
  PrBrief: ({ prId }: { prId: string }) => <div data-testid="pr-brief">{prId}</div>,
}));

afterEach(cleanup);

function renderTab(prBody: string | null) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <OverviewTab
        prId="p1"
        repoId="r1"
        number={482}
        diffPaths={[]}
        reviews={[]}
        onNavigate={() => {}}
        prBody={prBody}
        repoFullName="o/r"
        headSha="abc"
      />
    </NextIntlClientProvider>,
  );
}

describe("OverviewTab", () => {
  it("renders the PR brief above the description", () => {
    renderTab("Adds a limiter.");
    const brief = screen.getByTestId("pr-brief");
    expect(brief).toHaveTextContent("p1");
    expect(
      brief.compareDocumentPosition(screen.getByText("Description")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("Adds a limiter.")).toBeInTheDocument();
  });

  it("omits the description section when the PR has no body, keeps the brief", () => {
    renderTab(null);
    expect(screen.getByTestId("pr-brief")).toBeInTheDocument();
    expect(screen.queryByText("Description")).not.toBeInTheDocument();
  });
});
