import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { RecentRunsTable } from "./RecentRunsTable";
import { renderEval, summary } from "../test-utils";

afterEach(cleanup);

const runs = Array.from({ length: 5 }, (_, i) =>
  summary({
    id: `r${i}`,
    agent_version: 3 + i,
    started_at: `2026-05-${25 + i}T09:14:00.000Z`,
    cost_usd: i === 4 ? null : 0.23,
  }),
);

function Harness({ onCompare }: { onCompare: (ids: [string, string]) => void }) {
  const [sel, setSel] = React.useState<string[]>([]);
  return <RecentRunsTable runs={runs} selectedIds={sel} onSelectedIdsChange={setSel} onCompare={onCompare} timeZone="UTC" />;
}

describe("RecentRunsTable", () => {
  it("names each checkbox 'Select run vN, <date time>'", () => {
    renderEval(<Harness onCompare={() => {}} />);
    expect(screen.getByRole("checkbox", { name: "Select run v7, 2026-05-29 09:14" })).toBeInTheDocument();
  });

  it("enables Compare for exactly two and disables the other checkboxes", () => {
    const onCompare = vi.fn();
    renderEval(<Harness onCompare={onCompare} />);
    const compare = screen.getByRole("button", { name: "Compare" });
    expect(compare).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Select run v3/ }));
    expect(compare).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Select run v4/ }));
    expect(compare).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /Select run v5/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Select run v3/ })).toBeEnabled();
    fireEvent.click(compare);
    expect(onCompare).toHaveBeenCalledWith(["r0", "r1"]);
    fireEvent.click(screen.getByRole("checkbox", { name: /Select run v3/ }));
    expect(screen.getByRole("checkbox", { name: /Select run v5/ })).toBeEnabled();
  });

  it("shows a dash with a reason for an unknown cost", () => {
    renderEval(<Harness onCompare={() => {}} />);
    expect(screen.getByLabelText("Cost unknown: at least one case has no price")).toHaveTextContent("—");
  });

  it("shows the empty text", () => {
    renderEval(<RecentRunsTable runs={[]} selectedIds={[]} onSelectedIdsChange={() => {}} onCompare={() => {}} />);
    expect(screen.getByText("No runs in this range.")).toBeInTheDocument();
  });
});
