import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { IntentTraceSnapshot } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/runs.json";
import { IntentSection } from "./IntentSection";

afterEach(cleanup);

const RECORD = {
  pr_id: "p1",
  intent: "Add rate limiting to the public API.",
  type: "feature" as const,
  in_scope: [],
  out_of_scope: [],
  acceptance: [],
  sources: [{ id: "pr-description", kind: "pr_description" as const, ref: "PR description", tier: "direct" as const, chars: 10, truncated: false }],
  unresolved_refs: [{ kind: "external_url" as const, ref: "https://acme.atlassian.net/browse/ABC-1" }],
  confidence: 0.82,
  confidence_level: "high" as const,
  head_sha: "abc",
  provider: "openrouter",
  model: "deepseek/deepseek-v4-flash",
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: 0.001,
  derived_at: "2026-12-04T10:00:00.000Z",
};

function renderSection(intent: IntentTraceSnapshot | null | undefined) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <IntentSection intent={intent} />
    </NextIntlClientProvider>,
  );
}

describe("IntentSection", () => {
  it("renders nothing for an old trace without intent", () => {
    const { container } = renderSection(undefined);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText("PR intent")).not.toBeInTheDocument();
  });

  it("shows status, summary, level, model, the shared-cost note, sources and unresolved refs as text", () => {
    renderSection({ status: "cached", record: RECORD });
    expect(screen.getByText("PR intent")).toBeInTheDocument();
    expect(screen.getByText("Cached")).toBeInTheDocument();
    expect(screen.getByText("Add rate limiting to the public API.")).toBeInTheDocument();
    expect(screen.getByText("high · 82%")).toBeInTheDocument();
    expect(screen.getByText("openrouter/deepseek/deepseek-v4-flash")).toBeInTheDocument();
    expect(screen.getByText(/shared per PR, not included in run cost/)).toBeInTheDocument();
    expect(screen.getByText("pr-description")).toBeInTheDocument();
    expect(screen.getByText(/external_url: https:\/\/acme\.atlassian\.net/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows the reason for a failed / skipped step and no record fields", () => {
    renderSection({ status: "skipped", reason: "no_key" });
    expect(screen.getByText("Skipped")).toBeInTheDocument();
    expect(screen.getByText("no_key")).toBeInTheDocument();
    expect(screen.queryByText("Summary")).not.toBeInTheDocument();
  });
});
