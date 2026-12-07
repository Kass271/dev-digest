import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../../messages/en/prReview.json";
import { SplitBanner } from "./SplitBanner";

afterEach(cleanup);

const wrap = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );

describe("SplitBanner", () => {
  it("renders nothing unless too_big", () => {
    const { container } = wrap(<SplitBanner suggestion={{ too_big: false, total_lines: 10, proposed_splits: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("shows total lines and the proposed splits, with no action button", () => {
    wrap(
      <SplitBanner
        suggestion={{ too_big: true, total_lines: 612, proposed_splits: [{ name: "server", files: ["server/a.ts", "server/b.ts"] }] }}
      />,
    );
    expect(screen.getByText("This PR is large (612 changed lines)")).toBeInTheDocument();
    expect(screen.getByText("server")).toBeInTheDocument();
    expect(screen.getByText("server/a.ts, server/b.ts")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("shows the file count and only the first 3 paths of a big split", () => {
    const files = ["c/1.ts", "c/2.ts", "c/3.ts", "c/4.ts", "c/5.ts"];
    wrap(<SplitBanner suggestion={{ too_big: true, total_lines: 900, proposed_splits: [{ name: "client", files }] }} />);
    expect(screen.getByText(/5 files/)).toBeInTheDocument();
    expect(screen.getByText("c/1.ts, c/2.ts, c/3.ts")).toBeInTheDocument();
    expect(screen.getByText(/\+2 more/)).toBeInTheDocument();
    expect(screen.queryByText(/c\/4\.ts/)).toBeNull();
  });
});
