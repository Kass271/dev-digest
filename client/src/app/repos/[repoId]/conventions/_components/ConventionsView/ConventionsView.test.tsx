import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { ConventionCandidate } from "@devdigest/shared";
import { renderWithProviders, mockFetch, reply } from "../../../../../../test/render";
import { ConventionsView } from "./ConventionsView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cand = (id: string, rule: string, o: Partial<ConventionCandidate> = {}): ConventionCandidate => ({
  id,
  rule,
  evidence_path: `src/${id}.ts`,
  evidence_snippet: "const x = 1;",
  confidence: 0.7,
  accepted: false,
  ...o,
});

describe("ConventionsView", () => {
  it("empty → Run extraction POSTs extract and renders the candidates", async () => {
    const { calls } = mockFetch({
      "GET /repos/r1/conventions": [],
      "POST /repos/r1/conventions/extract": [cand("c1", "Use kebab-case file names"), cand("c2", "Wrap errors")],
    });
    renderWithProviders(<ConventionsView repoId="r1" repoName="acme/payments-api" />);
    expect(screen.getByRole("heading")).toHaveTextContent("Conventions in payments-api");
    fireEvent.click(await screen.findByText("Run extraction"));
    expect(await screen.findByText("Use kebab-case file names")).toBeInTheDocument();
    expect(screen.getByText(/2 candidates/)).toBeInTheDocument();
    expect(screen.getByText("Re-scan")).toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /repos/r1/conventions",
      "POST /repos/r1/conventions/extract",
    ]);
  });

  it("shows the not-indexed notice on 409 repo_not_indexed", async () => {
    mockFetch({
      "GET /repos/r1/conventions": [],
      "POST /repos/r1/conventions/extract": reply(409, {
        error: { code: "repo_not_indexed", message: "Repo has no clone" },
      }),
    });
    renderWithProviders(<ConventionsView repoId="r1" repoName="acme/payments-api" />);
    fireEvent.click(await screen.findByText("Run extraction"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This repo isn’t cloned/indexed yet");
  });

  it("shows the server message for other extraction errors", async () => {
    mockFetch({
      "GET /repos/r1/conventions": [],
      "POST /repos/r1/conventions/extract": reply(500, { error: { code: "llm_failed", message: "LLM timed out" } }),
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    fireEvent.click(await screen.findByText("Run extraction"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Extraction failed");
    expect(alert).toHaveTextContent("LLM timed out");
  });

  it("renders the stored list with the count and a Re-scan button", async () => {
    mockFetch({
      "GET /repos/r1/conventions": [cand("c1", "Rule one", { accepted: true }), cand("c2", "Rule two")],
    });
    renderWithProviders(<ConventionsView repoId="r1" repoName="acme/payments-api" />);
    expect(await screen.findByText("Rule one")).toBeInTheDocument();
    expect(screen.getByText("Rule two")).toBeInTheDocument();
    expect(screen.getByText(/2 candidates/)).toBeInTheDocument();
    expect(screen.getByText("Re-scan")).toBeInTheDocument();
    expect(screen.getAllByText("Accept as Skill")).toHaveLength(1);
  });
});
