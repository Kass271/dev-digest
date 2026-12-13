import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../intl.test-utils";
import { ArchitectureBody } from "./ArchitectureBody";

afterEach(cleanup);

describe("ArchitectureBody", () => {
  it("renders hostile text inertly and drops an invalid diagram (AC-22)", async () => {
    const { container } = renderWithIntl(
      <ArchitectureBody
        body={"The service entry point.\n\n<script>alert(1)</script>\n\n![x](http://e.example/p.png)"}
        diagram="flowchart LR A-->"
      />,
    );
    expect(screen.getByText("The service entry point.")).toBeVisible();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("md-image-placeholder")).toHaveTextContent("[image: x]");
    // The pending diagram host disappears once mermaid rejects the source.
    const root = container.firstElementChild!;
    await waitFor(() => expect(root.lastElementChild).toBeEmptyDOMElement(), { timeout: 10_000 });
    expect(container.querySelector("svg")).toBeNull();
  }, 15_000);
});
