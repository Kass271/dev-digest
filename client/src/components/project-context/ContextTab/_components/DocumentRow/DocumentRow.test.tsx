import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { ProjectDocument } from "@devdigest/shared";
import { renderWithProviders } from "../../../../../test/render";
import { DocumentRow } from "./DocumentRow";

afterEach(cleanup);

const DOC: ProjectDocument = { path: "docs/a.md", chars: 4000, source: "docs", used_by_agents: 0 };

function setup(doc: ProjectDocument | null, attached = false) {
  const onToggle = vi.fn();
  const onPreview = vi.fn();
  renderWithProviders(
    <DocumentRow path="docs/a.md" doc={doc} attached={attached} onToggle={onToggle} onPreview={onPreview} />,
  );
  return { onToggle, onPreview };
}

describe("DocumentRow", () => {
  it("shows the source and estimate, and reports toggle and preview", () => {
    const { onToggle, onPreview } = setup(DOC);
    expect(screen.getByText("docs")).toBeInTheDocument();
    expect(screen.getByText("~1,000 tokens")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "docs/a.md" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview docs/a.md" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  it("badges a document too large to read", () => {
    setup({ ...DOC, chars: null });
    expect(screen.getByText("Too large to read")).toBeInTheDocument();
  });

  it("badges a missing attachment and offers no preview", () => {
    setup(null, true);
    expect(screen.getByRole("checkbox", { name: "docs/a.md" })).toBeChecked();
    expect(screen.getByText("Missing")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Preview/ })).toBeNull();
  });
});
