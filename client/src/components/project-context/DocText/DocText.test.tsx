import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DocText } from "./DocText";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("DocText (AC-16)", () => {
  it("renders hostile Markdown inert: no script, no image, no request, no edit control", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { container } = render(<DocText text={"<script>alert(1)</script>\n\n![x](http://evil.example/p.png)"} />);
    expect(container.querySelector("script, img, textarea, input, button, [contenteditable]")).toBeNull();
    expect(screen.getByTestId("md-image-placeholder")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
