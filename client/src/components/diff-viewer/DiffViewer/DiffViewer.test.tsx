import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile } from "@/lib/types";
import shell from "../../../../messages/en/shell.json";
import { DiffViewer } from "./DiffViewer";
import type { DiffAnnotation } from "../annotations";
import type { DiffCommentApi } from "../comments";

afterEach(cleanup);

const PATCH = "@@ -1,2 +1,3 @@\n ctx one\n+added two\n+added three";
const FILE = { path: "src/a.ts", additions: 2, deletions: 0, patch: PATCH } as unknown as PrFile;

const ann = (over: Partial<DiffAnnotation> = {}): DiffAnnotation => ({
  id: "f1",
  path: "src/a.ts",
  startLine: 2,
  endLine: 3,
  color: "rgb(255, 0, 0)",
  label: "Bug here",
  render: () => <div>annotation body</div>,
  ...over,
});

function renderViewer(props: Partial<React.ComponentProps<typeof DiffViewer>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ shell }}>
      <DiffViewer files={[FILE]} {...props} />
    </NextIntlClientProvider>,
  );
}

describe("DiffViewer annotations", () => {
  it("renders the slot under the end line and colours the bar", () => {
    renderViewer({ annotations: [ann()] });
    expect(screen.getByText("annotation body")).toBeInTheDocument();
    const bars = screen.getAllByTestId("diff-line-bar");
    expect(bars).toHaveLength(2);
    expect(bars[0]).toHaveStyle({ background: "rgb(255, 0, 0)" });
    // the slot sits in the wrapper of the last line ("added three")
    const row = screen.getByText("added three").closest("div")!.parentElement!;
    expect(within(row).getByText("annotation body")).toBeInTheDocument();
  });

  it("renders unanchored annotations at the file bottom", () => {
    renderViewer({ annotations: [ann({ startLine: 90, endLine: 91 })] });
    expect(screen.getByText("annotation body")).toBeInTheDocument();
    expect(screen.queryByTestId("diff-line-bar")).toBeNull();
  });

  it("shows annotations even when comments are hidden", () => {
    const commenting = { comments: [], showComments: false, canComment: false } as unknown as DiffCommentApi;
    renderViewer({ commenting, annotations: [ann()] });
    expect(screen.getByText("annotation body")).toBeInTheDocument();
  });

  it("a null colour renders no bar", () => {
    renderViewer({ annotations: [ann({ color: null })] });
    expect(screen.queryByTestId("diff-line-bar")).toBeNull();
    expect(screen.getByText("annotation body")).toBeInTheDocument();
  });

  it("without annotations nothing changes", () => {
    renderViewer();
    expect(screen.queryByTestId("diff-line-bar")).toBeNull();
    expect(screen.getByText("added two")).toBeInTheDocument();
  });
});

describe("DiffViewer target", () => {
  it("marks only the targeted file and line", () => {
    const other = { ...FILE, path: "src/b.ts" } as PrFile;
    const { container } = renderViewer({ files: [FILE, other], target: { path: "src/a.ts", line: 2 } });
    const current = container.querySelectorAll("[aria-current]");
    expect([...current].map((el) => el.getAttribute("aria-current"))).toEqual(["true", "location"]);
    expect(current[1]).toHaveTextContent("added two");
  });
});
