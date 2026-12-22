import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClientProvider } from "@tanstack/react-query";
import type { FindingRecord } from "@devdigest/shared";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import evalCase from "../../../../../../../../../../messages/en/evalCase.json";
import { makeQueryClient, mockFetch, reply } from "@/test/render";
import { TurnIntoEvalCase } from "./TurnIntoEvalCase";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const F: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: "2026-12-20T00:00:00Z",
  dismissed_at: null,
};

const DRAFT = {
  owner_id: "a1",
  name: "hardcoded-key",
  input_diff: "--- a/src/config.ts\n+++ b/src/config.ts\n@@ -1 +1,2 @@\n a\n+b",
  input_meta: null,
  expected_output: [{ kind: "must_find", file: "src/config.ts", start_line: 2 }],
  source_finding_id: "f1",
  warnings: [],
};

function renderAction(f: FindingRecord) {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ prReview, evalCase }}>
        <TurnIntoEvalCase f={f} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("TurnIntoEvalCase", () => {
  it("AC-20: disabled with a visible, described hint while untriaged", () => {
    const { calls } = mockFetch({});
    renderAction({ ...F, accepted_at: null });
    const btn = screen.getByRole("button", { name: "Turn into eval case" });
    expect(btn).toBeDisabled();
    expect(screen.getByText("Accept or dismiss the finding first")).toBeInTheDocument();
    expect(btn).toHaveAccessibleDescription("Accept or dismiss the finding first");
    fireEvent.click(btn);
    expect(calls).toHaveLength(0);
  });

  it("opens the editor with the draft after exactly one draft request", async () => {
    const { calls } = mockFetch({ "POST /findings/f1/eval-case-draft": DRAFT, "GET /agents/a1/eval-cases": [] });
    renderAction(F);
    fireEvent.click(screen.getByRole("button", { name: "Turn into eval case" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("hardcoded-key");
    expect(calls.filter((c) => c.path === "/findings/f1/eval-case-draft")).toHaveLength(1);
  });

  it("renders the editor outside the finding card, so the card's dimming does not apply", async () => {
    mockFetch({ "POST /findings/f1/eval-case-draft": DRAFT, "GET /agents/a1/eval-cases": [] });
    const { container } = renderAction(F);
    fireEvent.click(screen.getByRole("button", { name: "Turn into eval case" }));
    const dialog = await screen.findByRole("dialog");
    // The dialog is portaled to <body>, not nested in the (possibly dimmed) card subtree.
    expect(container.contains(dialog)).toBe(false);
    // It still sits in the document.
    expect(document.body.contains(dialog)).toBe(true);
  });

  it("shows agent_missing inline in the action row", async () => {
    mockFetch({ "POST /findings/f1/eval-case-draft": reply(409, { error: { code: "agent_missing", message: "gone" } }) });
    renderAction(F);
    fireEvent.click(screen.getByRole("button", { name: "Turn into eval case" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("no longer exists"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
