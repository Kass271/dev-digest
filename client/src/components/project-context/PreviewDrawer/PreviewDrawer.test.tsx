import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders, mockFetch } from "../../../test/render";
import { PreviewDrawer } from "./PreviewDrawer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PreviewDrawer", () => {
  it("shows the document read-only and inert, and toggles Attach (AC-16, AC-37)", async () => {
    const { calls } = mockFetch({
      "GET /repos/r1/context/documents/content": {
        path: "docs/a.md",
        commit_sha: "abc1234",
        chars: 2000,
        text: "# Heading A\n\n<script>alert(1)</script>\n\n![x](http://evil.example/p.png)",
      },
    });
    const onToggle = vi.fn();
    renderWithProviders(
      <PreviewDrawer
        repoId="r1"
        doc={{ path: "docs/a.md", chars: 2000, source: "docs", used_by_agents: 2 }}
        attached={false}
        onToggle={onToggle}
        onClose={() => {}}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Heading A" })).toBeInTheDocument();
    expect(screen.getByText("docs")).toBeInTheDocument();
    expect(screen.getByText("~500 tokens")).toBeInTheDocument();
    expect(screen.getByText("Used by 2 agents")).toBeInTheDocument();
    expect(document.querySelector("script, img, textarea, [contenteditable]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Attach" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
  });
});
