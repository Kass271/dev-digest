import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrIntentRecord, PrIntentResponse } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";
import { IntentPanel } from "./IntentPanel";

const mutate = vi.fn();
let query: { data?: PrIntentResponse; isLoading?: boolean; isError?: boolean } = {};
let mutation: { isPending: boolean; isError: boolean } = { isPending: false, isError: false };

vi.mock("@/lib/hooks/intent", () => ({
  usePrIntent: () => query,
  useDeriveIntent: () => ({ ...mutation, mutate }),
}));

beforeEach(() => {
  mutate.mockReset();
  query = {};
  mutation = { isPending: false, isError: false };
});
afterEach(cleanup);

const RECORD: PrIntentRecord = {
  pr_id: "p1",
  intent: "Add rate limiting to the public API.",
  type: "feature",
  in_scope: ["limiter middleware"],
  out_of_scope: ["auth changes"],
  acceptance: ["Requests over the limit get 429"],
  evidence: [],
  sources: [
    { id: "pr-description", kind: "pr_description", ref: "PR description", tier: "direct", chars: 40, truncated: false },
  ],
  unresolved_refs: [{ kind: "external_url", ref: "https://acme.atlassian.net/browse/ABC-1" }],
  confidence: 0.82,
  confidence_level: "high",
  head_sha: "abc",
  provider: "openrouter",
  model: "deepseek/deepseek-v4-flash",
  tokens_in: 100,
  tokens_out: 50,
  cost_usd: 0.001,
  derived_at: "2026-12-04T10:00:00.000Z",
};

function renderPanel() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <IntentPanel prId="p1" />
    </NextIntlClientProvider>,
  );
}

describe("IntentPanel", () => {
  it("shows the summary, confidence badge, scope and sources", () => {
    query = { data: { intent: RECORD, stale: false, cached: false } };
    renderPanel();
    expect(screen.getByText("Add rate limiting to the public API.")).toBeInTheDocument();
    expect(screen.getByText("Confidence High · 82%")).toBeInTheDocument();
    expect(screen.getByText("Feature")).toBeInTheDocument();
    expect(screen.getByText("limiter middleware")).toBeInTheDocument();
    expect(screen.getByText("auth changes")).toBeInTheDocument();
    expect(screen.getByText("Requests over the limit get 429")).toBeInTheDocument();
    expect(screen.getByText("PR description — PR description")).toBeInTheDocument();
    expect(screen.getByText(/openrouter\/deepseek\/deepseek-v4-flash/)).toBeInTheDocument();
    expect(screen.queryByText(messages.intent.stale)).not.toBeInTheDocument();
    expect(screen.queryByText(messages.intent.inferredHint)).not.toBeInTheDocument();
  });

  it("empty state: clicking Derive intent derives without force", () => {
    query = { data: { intent: null, stale: false, cached: false } };
    renderPanel();
    expect(screen.getByText("No intent derived yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Derive intent" }));
    expect(mutate).toHaveBeenCalledWith({ force: false });
  });

  it("Re-derive forces a fresh derivation and is disabled while pending", () => {
    query = { data: { intent: RECORD, stale: false, cached: false } };
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Re-derive" }));
    expect(mutate).toHaveBeenCalledWith({ force: true });
    cleanup();
    mutation = { isPending: true, isError: false };
    renderPanel();
    expect(screen.getByRole("button", { name: "Deriving…" })).toBeDisabled();
  });

  it("shows a cached marker only when the intent was served from storage", () => {
    query = { data: { intent: RECORD, stale: false, cached: true } };
    const { unmount } = renderPanel();
    expect(screen.getByText(messages.intent.cached)).toBeInTheDocument();
    unmount();
    query = { data: { intent: RECORD, stale: false, cached: false } };
    renderPanel();
    expect(screen.queryByText(messages.intent.cached)).not.toBeInTheDocument();
  });

  it("shows the stale notice when the PR moved on", () => {
    query = { data: { intent: RECORD, stale: true, cached: false } };
    renderPanel();
    expect(screen.getByText(messages.intent.stale)).toBeInTheDocument();
  });

  it("hints that the intent was inferred when there is no description, issue or doc", () => {
    query = { data: { intent: { ...RECORD, sources: [{ ...RECORD.sources[0]!, id: "branch", kind: "branch" }] }, stale: false, cached: false } };
    renderPanel();
    expect(screen.getByText(messages.intent.inferredHint)).toBeInTheDocument();
  });

  it("renders an unresolved external URL as plain text, never a link", () => {
    query = { data: { intent: RECORD, stale: false, cached: false } };
    renderPanel();
    expect(screen.getByText(/https:\/\/acme\.atlassian\.net\/browse\/ABC-1/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows an inline error when deriving fails", () => {
    query = { data: { intent: null, stale: false, cached: false } };
    mutation = { isPending: false, isError: true };
    renderPanel();
    expect(screen.getByText(messages.intent.deriveError)).toBeInTheDocument();
  });

  it("shows a load error and no derive button when the query fails", () => {
    query = { isError: true };
    renderPanel();
    expect(screen.getByText(messages.intent.loadError)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
