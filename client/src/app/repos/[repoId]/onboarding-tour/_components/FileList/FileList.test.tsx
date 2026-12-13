import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithIntl } from "../../intl.test-utils";
import { FileList } from "./FileList";

afterEach(cleanup);

const repo = { full_name: "acme/payments-api", default_branch: "main" };

describe("FileList", () => {
  it("links each file to GitHub in a new tab (AC-23)", () => {
    renderWithIntl(<FileList repo={repo} files={[{ path: "src/server.ts", note: "App bootstrap" }]} />);
    const link = screen.getByRole("link", { name: "Open src/server.ts" });
    expect(link).toHaveTextContent("Open");
    expect(link).toHaveAttribute("href", "https://github.com/acme/payments-api/blob/main/src/server.ts");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("— App bootstrap")).toBeInTheDocument();
  });

  it("says so when there are no chains (AC-28)", () => {
    renderWithIntl(<FileList repo={repo} files={[]} />);
    expect(screen.getByText("No dependency chains were found in the index.")).toBeInTheDocument();
  });
});
