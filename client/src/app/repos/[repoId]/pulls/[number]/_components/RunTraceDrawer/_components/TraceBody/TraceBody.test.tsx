import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/runs.json";
import { TraceBody } from "./TraceBody";

afterEach(cleanup);

const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, findings: 0, grounding: "0/0 passed" },
  prompt_assembly: { system: "sys", skills: null, memory: null, specs: null, user: "u" },
  tool_calls: [],
  raw_output: "",
  memory_pulled: [],
  specs_read: [],
  log: [],
};

function renderBody(trace: RunTrace) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <TraceBody trace={trace} findings={[]} />
    </NextIntlClientProvider>,
  );
}

describe("TraceBody — skills used", () => {
  it("renders a `name vN` chip per skill used", () => {
    renderBody({
      ...TRACE,
      skills_used: [
        { id: "s1", name: "pr-quality-rubric", version: 3 },
        { id: "s2", name: "no-then-chains", version: 1 },
      ],
    });
    const chips = screen.getAllByTestId("trace-skill-chip").map((c) => c.textContent);
    expect(chips).toEqual(["pr-quality-rubric v3", "no-then-chains v1"]);
  });

  it("renders no Skills row when skills_used is null or empty", () => {
    renderBody({ ...TRACE, skills_used: null });
    expect(screen.queryByTestId("trace-skill-chip")).not.toBeInTheDocument();
    expect(screen.queryByText("Skills")).not.toBeInTheDocument();
  });
});
