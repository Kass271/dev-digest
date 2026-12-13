import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, within } from "@testing-library/react";
import { renderWithIntl } from "../../intl.test-utils";
import { FirstTasks } from "./FirstTasks";

afterEach(cleanup);

describe("FirstTasks", () => {
  it("shows title, scope only when known, and the complexity badge (AC-25)", () => {
    renderWithIntl(
      <FirstTasks
        tasks={[
          { title: "Add a health probe", scope: null, complexity: "medium" },
          { title: "Backfill tests", scope: "test/ratelimit.test.ts", complexity: "low" },
        ]}
      />,
    );
    const [first, second] = screen.getAllByRole("listitem");
    expect(first!.textContent).toBe("Add a health probeMedium complexity");
    expect(within(second!).getByText("test/ratelimit.test.ts")).toBeInTheDocument();
    expect(within(second!).getByText("Low complexity")).toBeInTheDocument();
  });

  it("says so when there are no tasks (AC-28)", () => {
    renderWithIntl(<FirstTasks tasks={[]} />);
    expect(screen.getByText("No starter tasks were suggested.")).toBeInTheDocument();
  });
});
