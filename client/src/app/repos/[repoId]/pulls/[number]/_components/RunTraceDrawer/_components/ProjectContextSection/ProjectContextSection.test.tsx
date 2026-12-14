import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ProjectContextTrace } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/runs.json";
import { ProjectContextSection } from "./ProjectContextSection";

afterEach(cleanup);

const CONTEXT: ProjectContextTrace = {
  commit_sha: "abcdef1234567890",
  budget_chars: 60_000,
  included: [
    {
      path: "docs/a.md",
      chars: 4_800,
      tokens: 1_200,
      via_agent: true,
      via_skills: [],
      sent_text: "### docs/a.md\nRate limits: 100 rpm",
    },
    {
      path: "docs/specs/s.md",
      chars: 800,
      tokens: 200,
      via_agent: false,
      via_skills: ["api-rules"],
      sent_text: "### docs/specs/s.md\nspec body",
    },
  ],
  skipped: [
    { path: "docs/gone.md", reason: "missing" },
    { path: "docs/big.md", reason: "over_budget" },
  ],
};

function renderSection() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <ProjectContextSection context={CONTEXT} />
    </NextIntlClientProvider>,
  );
}

describe("ProjectContextSection", () => {
  it("shows the short commit SHA and one collapsed row per document with tokens and source", () => {
    renderSection();
    expect(screen.getByText("abcdef1")).toBeInTheDocument();
    // The accessible name keeps the visible token count and source, not only the path.
    const a = screen.getByRole("button", { name: /docs\/a\.md.*~1,200 tokens.*via agent/ });
    expect(a).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("button", { name: /docs\/specs\/s\.md.*~200 tokens.*via skill api-rules/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Rate limits/)).not.toBeInTheDocument();
  });

  it("expands a row to the exact sent text and opens the full view", () => {
    renderSection();
    const row = screen.getByRole("button", { name: /docs\/a\.md/ });
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Rate limits/).textContent).toBe("### docs/a.md\nRate limits: 100 rpm");
    fireEvent.click(screen.getByRole("button", { name: "Open full view" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Rate limits: 100 rpm");
  });

  it("lists skipped documents with their reason", () => {
    renderSection();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["docs/gone.md — missing", "docs/big.md — over budget"]);
  });
});
