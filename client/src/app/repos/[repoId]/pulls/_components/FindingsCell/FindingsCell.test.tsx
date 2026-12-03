/** FindingsCell — PR list Findings column: per-severity counts + hover/focus tooltip. */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFindingCounts, PrFindingPreview } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/prReview.json";
import { FindingsCell } from "./FindingsCell";

afterEach(cleanup);

const PREVIEWS: PrFindingPreview[] = [
  { severity: "CRITICAL", title: "Hardcoded secret", file: "src/config.ts", start_line: 11, category: "security" },
  { severity: "WARNING", title: "N+1 query", file: "src/db.ts", start_line: 40, category: "perf" },
];

function renderCell(findings?: PrFindingCounts | null, previews?: PrFindingPreview[] | null) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <FindingsCell findings={findings} previews={previews} />
    </NextIntlClientProvider>,
  );
}

describe("FindingsCell", () => {
  it("renders counts for non-zero severities only", () => {
    renderCell({ CRITICAL: 1, WARNING: 2, SUGGESTION: 0 }, PREVIEWS);
    const trigger = screen.getByRole("button", { name: /findings of the latest review/i });
    expect(trigger).toHaveAccessibleName("Findings of the latest review: 1 critical, 2 warnings");
    expect(within(trigger).getByText("1")).toBeInTheDocument();
    expect(within(trigger).getByText("2")).toBeInTheDocument();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows the tooltip on hover with the run title, items and '+N more'", () => {
    renderCell({ CRITICAL: 1, WARNING: 2, SUGGESTION: 1 }, PREVIEWS);
    const trigger = screen.getByRole("button");
    fireEvent.mouseEnter(trigger);
    const tip = screen.getByRole("tooltip");
    expect(within(tip).getByText("4 findings in this run")).toBeInTheDocument();
    expect(within(tip).getByText("Hardcoded secret")).toBeInTheDocument();
    expect(within(tip).getByText("src/config.ts:11")).toBeInTheDocument();
    expect(within(tip).getByText("security")).toBeInTheDocument();
    expect(within(tip).getByText("N+1 query")).toBeInTheDocument();
    expect(within(tip).getByText("src/db.ts:40")).toBeInTheDocument();
    expect(within(tip).getByText("+2 more")).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-describedby", tip.id);
  });

  it("shows the tooltip on keyboard focus and hides it on blur / Escape", () => {
    renderCell({ CRITICAL: 1, WARNING: 0, SUGGESTION: 0 }, PREVIEWS.slice(0, 1));
    const trigger = screen.getByRole("button");
    act(() => trigger.focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent("1 finding in this run");
    expect(screen.queryByText(/more/)).not.toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.click(trigger); // click re-opens it (touch / pointer users)
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    act(() => trigger.blur());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("a mouse click after hover keeps the tooltip open (click never closes it)", () => {
    renderCell({ CRITICAL: 1, WARNING: 0, SUGGESTION: 0 }, PREVIEWS.slice(0, 1));
    const trigger = screen.getByRole("button");
    fireEvent.mouseEnter(trigger.parentElement!);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });

  it("does not let clicks bubble to the (clickable) PR row", () => {
    let bubbled = 0;
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <div onClick={() => bubbled++}>
          <FindingsCell findings={{ CRITICAL: 1, WARNING: 0, SUGGESTION: 0 }} previews={PREVIEWS} />
        </div>
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(bubbled).toBe(0);
  });

  it("renders an em-dash when unreviewed or there are no findings", () => {
    renderCell(null, null);
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    cleanup();
    renderCell({ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 }, []);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
