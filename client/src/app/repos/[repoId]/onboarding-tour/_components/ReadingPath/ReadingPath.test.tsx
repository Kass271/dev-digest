import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithIntl } from "../../intl.test-utils";
import { ReadingPath } from "./ReadingPath";

afterEach(cleanup);

const repo = { full_name: "acme/payments-api", default_branch: "main" };

describe("ReadingPath", () => {
  it("numbers files in response order and encodes their links (AC-23)", () => {
    renderWithIntl(
      <ReadingPath
        repo={repo}
        files={[
          { path: "docs/my file#1.md", why: "Start here", rank_percentile: 10 },
          { path: "src/server.ts", why: null, rank_percentile: 90 },
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("1docs/my file#1.mdStart here");
    expect(items[1]).toHaveTextContent("2src/server.ts");
    expect(screen.getByRole("link", { name: "docs/my file#1.md" }).getAttribute("href")).toMatch(
      /\/docs\/my%20file%231\.md$/,
    );
  });

  it("says so when there are no ranked files (AC-28)", () => {
    renderWithIntl(<ReadingPath repo={repo} files={[]} />);
    expect(screen.getByText("No ranked files were found.")).toBeInTheDocument();
  });
});
