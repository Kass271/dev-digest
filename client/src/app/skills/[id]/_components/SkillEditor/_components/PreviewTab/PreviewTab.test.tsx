import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithProviders } from "../../../../../../../test/render";
import { PreviewTab } from "./PreviewTab";
import { safeUrl } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PreviewTab", () => {
  it("renders the given (draft) body as Markdown", () => {
    renderWithProviders(<PreviewTab body={"# Rubric\n- **bold** item"} />);
    expect(screen.getByRole("heading", { name: "Rubric" })).toBeInTheDocument();
    expect(screen.getByText("bold").tagName).toBe("STRONG");
  });

  it("does not render <script> or raw <img onerror> as HTML", () => {
    const { container } = renderWithProviders(
      <PreviewTab body={'hi <script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n<iframe src="http://evil"></iframe>'} />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
  });

  it("renders ![x](http://evil/p.png) as alt text with no <img> and no request", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const ImageSpy = vi.fn();
    vi.stubGlobal("Image", ImageSpy);
    const { container } = renderWithProviders(<PreviewTab body={"look ![x](http://evil/p.png) here"} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("skill-preview")).toHaveTextContent("look x here");
    expect(container.innerHTML).not.toContain("evil");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(ImageSpy).not.toHaveBeenCalled();
  });

  it("opens links in a new tab with noreferrer noopener and drops javascript: URLs", () => {
    renderWithProviders(<PreviewTab body={"[docs](https://example.com) [bad](javascript:alert(1))"} />);
    const link = screen.getByText("docs").closest("a")!;
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
    expect(screen.getByText("bad").closest("a")).not.toHaveAttribute("href");
    expect(safeUrl("data:text/html,x")).toBe("");
  });

  it("shows an empty hint for an empty body", () => {
    renderWithProviders(<PreviewTab body="  " />);
    expect(screen.getByText("Nothing to preview — the body is empty.")).toBeInTheDocument();
  });
});
