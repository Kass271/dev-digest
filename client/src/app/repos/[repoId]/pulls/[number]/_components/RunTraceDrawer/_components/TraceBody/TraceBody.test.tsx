import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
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

  it("shows `+T tok` per chip, the total with its share of input, and the total on the prompt block", () => {
    renderBody({
      ...TRACE,
      prompt_assembly: { ...TRACE.prompt_assembly, skills: "<skill>…</skill>" },
      skills_used: [
        { id: "s1", name: "pr-quality-rubric", version: 3, tokens: 1200 },
        { id: "s2", name: "no-then-chains", version: 1, tokens: 300 },
      ],
    });
    const chips = screen.getAllByTestId("trace-skill-chip").map((c) => c.textContent);
    expect(chips).toEqual(["pr-quality-rubric v3 · +1,200 tok", "no-then-chains v1 · +300 tok"]);
    // 1500 / 12000 tokens_in = 12.5%
    expect(screen.getByTestId("trace-skills-total")).toHaveTextContent("+1,500 tokens (12.5% of input)");
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("Skills (dynamic) · +1,500 tokens")).toBeInTheDocument();
  });

  it("keeps the plain chip and no total when the trace has no token counts", () => {
    renderBody({
      ...TRACE,
      prompt_assembly: { ...TRACE.prompt_assembly, skills: "<skill>…</skill>" },
      skills_used: [{ id: "s1", name: "pr-quality-rubric", version: 3 }],
    });
    expect(screen.getByTestId("trace-skill-chip")).toHaveTextContent("pr-quality-rubric v3");
    expect(screen.queryByTestId("trace-skills-total")).not.toBeInTheDocument();
  });

  it("omits the percentage when tokens_in is 0", () => {
    renderBody({
      ...TRACE,
      stats: { ...TRACE.stats, tokens_in: 0 },
      skills_used: [{ id: "s1", name: "a", version: 1, tokens: 40 }],
    });
    expect(screen.getByTestId("trace-skills-total")).toHaveTextContent(/^\+40 tokens$/);
  });
});

describe("TraceBody — PR intent", () => {
  it("has no intent section or prompt block for an old trace", () => {
    renderBody(TRACE);
    expect(screen.queryByText("PR intent")).not.toBeInTheDocument();
  });

  it("renders the intent section when the trace has an intent snapshot", () => {
    renderBody({ ...TRACE, intent: { status: "failed", reason: "timeout" } });
    expect(screen.getByText("PR intent")).toBeInTheDocument();
    expect(screen.getByText("timeout")).toBeInTheDocument();
  });

  it("shows the intent prompt block only when prompt_assembly.intent is set", () => {
    renderBody({ ...TRACE, prompt_assembly: { ...TRACE.prompt_assembly, intent: "<untrusted>x</untrusted>" } });
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("PR intent (dynamic)")).toBeInTheDocument();
  });
});

describe("TraceBody — project context", () => {
  const withSpecs: RunTrace = { ...TRACE, prompt_assembly: { ...TRACE.prompt_assembly, specs: "spec text" } };

  it("keeps the old prompt block and adds no section for a trace without project_context", () => {
    renderBody(withSpecs);
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("Project context (dynamic)")).toBeInTheDocument();
    expect(screen.queryByText("Project Context Attached Specs")).not.toBeInTheDocument();
  });

  it("keeps the stored document order in Specs read and the attached specs (PC-AC-42)", () => {
    const paths = ["docs/z.md", "docs/a.md"];
    renderBody({
      ...withSpecs,
      specs_read: paths,
      project_context: {
        commit_sha: "abcdef1234567890",
        budget_chars: 60_000,
        included: paths.map((path) => ({
          path,
          chars: 4,
          tokens: 1,
          via_agent: true,
          via_skills: [],
          sent_text: "body",
        })),
        skipped: [],
      },
    });
    const shown = () => screen.getAllByText(/^docs\/[za]\.md$/).map((el) => el.textContent);
    expect(shown()).toEqual(paths); // "Specs read"
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(shown()).toEqual([...paths, ...paths]); // plus the attached specs rows
  });

  it("replaces the specs prompt block with the attached specs section", () => {
    renderBody({
      ...withSpecs,
      project_context: { commit_sha: "abcdef1234567890", budget_chars: 60_000, included: [], skipped: [] },
    });
    fireEvent.click(screen.getByText("Prompt assembly"));
    expect(screen.getByText("Project Context Attached Specs")).toBeInTheDocument();
    expect(screen.queryByText("Project context (dynamic)")).not.toBeInTheDocument();
  });
});
