import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClientProvider } from "@tanstack/react-query";
import type { EvalCaseDraft } from "@devdigest/shared";
import evalCase from "../../../messages/en/evalCase.json";
import { makeQueryClient, mockFetch } from "../../test/render";
import { EvalCaseEditor, type EvalCaseEditorProps } from "./EvalCaseEditor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DIFF = "--- a/src/config.ts\n+++ b/src/config.ts\n@@ -10,3 +10,4 @@\n a\n+b\n c\n d";

function renderEditor(props: Partial<EvalCaseEditorProps> = {}) {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={makeQueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ evalCase }}>
        <EvalCaseEditor agentId="a1" agentName="Security Reviewer" onClose={onClose} {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { onClose };
}

const draft = (kind: "must_find" | "must_not_flag"): EvalCaseDraft => ({
  owner_id: "a1",
  name: "stripe-key",
  input_diff: DIFF,
  input_meta: { title: "T", description: "D" },
  expected_output: [{ kind, file: "src/config.ts", start_line: 11 }],
  source_finding_id: "f1",
  warnings: [],
});

const expected = () => screen.getByRole("textbox", { name: "Expected output (JSON)" });
const posts = <T extends { method: string }>(calls: T[]) => calls.filter((c) => c.method === "POST");
const SAVED = { id: "c1", name: "stripe-key" };

describe("EvalCaseEditor", () => {
  it("AC-21: a must_not_flag draft needs the confirm tick; one create request, nothing before", async () => {
    const { calls } = mockFetch({ "GET /agents/a1/eval-cases": [], "POST /agents/a1/eval-cases": SAVED });
    const { onClose } = renderEditor({ draft: draft("must_not_flag") });
    const save = screen.getByRole("button", { name: "Save" });
    await waitFor(() => expect(calls.some((c) => c.path === "/agents/a1/eval-cases")).toBe(true));
    expect(save).toBeDisabled();
    expect(posts(calls)).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox", { name: "Confirm: this location must not be flagged" }));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() => expect(posts(calls)).toHaveLength(1));
    expect(posts(calls)[0]!.body).toMatchObject({
      owner_kind: "agent",
      name: "stripe-key",
      input_diff: DIFF,
      source_finding_id: "f1",
      expected_output: [{ kind: "must_not_flag", file: "src/config.ts", start_line: 11 }],
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("AC-22: badge states, skeleton, Files tab, empty new case", () => {
    mockFetch({ "GET /agents/a1/eval-cases": [] });
    renderEditor();
    // new case opens with one must_find skeleton
    expect(JSON.parse((expected() as HTMLTextAreaElement).value)).toHaveLength(1);
    fireEvent.change(expected(), { target: { value: "[{" } });
    expect(screen.getByRole("status")).toHaveTextContent("invalid JSON");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(expected(), { target: { value: '[{"kind":"must_find","start_line":3}]' } });
    expect(screen.getByRole("status")).toHaveTextContent("Expectation 1: file is required");
    fireEvent.change(expected(), { target: { value: "[]" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Finding skeleton" }));
    expect(JSON.parse((expected() as HTMLTextAreaElement).value)).toHaveLength(1);
    fireEvent.change(screen.getByRole("textbox", { name: "Diff" }), { target: { value: DIFF } });
    fireEvent.click(screen.getByRole("button", { name: "Files" }));
    expect(screen.getByText("src/config.ts")).toBeInTheDocument();
    expect(screen.getByText("+1 −0")).toBeInTheDocument();
  });

  it("AC-23: run on save sends one run with case_ids; Run case disabled while dirty", async () => {
    const { calls } = mockFetch({
      "GET /agents/a1/eval-cases": [],
      "PUT /eval-cases/c1": SAVED,
      "POST /agents/a1/eval-runs": { id: "r1" },
    });
    const { onClose } = renderEditor({ evalCase: { ...draft("must_find"), id: "c1", owner_kind: "agent", notes: null } });
    const runCase = screen.getByRole("button", { name: "Run case" });
    expect(runCase).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "stripe-key-2" } });
    expect(runCase).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: "Run on save" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const runs = calls.filter((c) => c.path === "/agents/a1/eval-runs");
    expect(runs).toHaveLength(1);
    expect(runs[0]!.body).toEqual({ case_ids: ["c1"] });
  });

  it("AC-24: edits survive tab switches; Cancel asks before discarding", () => {
    mockFetch({ "GET /agents/a1/eval-cases": [] });
    const { onClose } = renderEditor({ draft: draft("must_find") });
    fireEvent.change(screen.getByRole("textbox", { name: "Diff" }), { target: { value: DIFF + "\n+extra" } });
    fireEvent.click(screen.getByRole("button", { name: "PR meta" }));
    fireEvent.click(screen.getByRole("button", { name: "Diff" }));
    expect(screen.getByRole("textbox", { name: "Diff" })).toHaveValue(DIFF + "\n+extra");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Discard unsaved changes?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("AC-42: diff and PR meta HTML is shown as text", () => {
    mockFetch({ "GET /agents/a1/eval-cases": [] });
    const html = "+<img src=x onerror=alert(1)>";
    const d = { ...draft("must_find"), input_diff: `${DIFF}\n${html}`, input_meta: { title: "<script>x</script>", description: null } };
    renderEditor({ draft: d });
    expect(screen.getByDisplayValue(new RegExp("onerror=alert"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "PR meta" }));
    expect(screen.getByDisplayValue("<script>x</script>")).toBeInTheDocument();
    expect(document.querySelector("img, script")).toBeNull();
  });

  it("shows a server 409 inline", async () => {
    mockFetch({
      "GET /agents/a1/eval-cases": [],
      "POST /agents/a1/eval-cases": { __reply: true, status: 409, body: { error: { code: "duplicate_case_name", message: "Name taken" } } },
    });
    renderEditor({ draft: draft("must_find") });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("duplicate_case_name: Name taken");
  });
});
