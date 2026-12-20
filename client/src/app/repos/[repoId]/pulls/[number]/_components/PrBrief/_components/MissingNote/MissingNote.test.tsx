import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import briefMessages from "../../../../../../../../../../messages/en/brief.json";
import prReviewMessages from "../../../../../../../../../../messages/en/prReview.json";
import { MissingNote } from "./MissingNote";

afterEach(cleanup);

const wrap = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ brief: briefMessages, prReview: prReviewMessages }}>
      {ui}
    </NextIntlClientProvider>,
  );

describe("MissingNote", () => {
  it("names the missing inputs (AC-33)", () => {
    wrap(<MissingNote missing={["intent", "blast"]} />);
    expect(screen.getByText("Generated without: Intent, Blast radius.")).toBeInTheDocument();
  });

  it("renders nothing when nothing is missing", () => {
    const { container } = wrap(<MissingNote missing={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
