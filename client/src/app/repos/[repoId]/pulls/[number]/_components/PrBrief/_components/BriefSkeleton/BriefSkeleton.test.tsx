import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { BriefSkeleton } from "./BriefSkeleton";

afterEach(cleanup);

describe("BriefSkeleton", () => {
  it("shows placeholder lines for both cards", () => {
    render(<BriefSkeleton />);
    expect(screen.getByTestId("brief-skeleton").querySelectorAll(".skeleton")).toHaveLength(10);
  });
});
