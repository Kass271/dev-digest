import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, screen, fireEvent } from "@testing-library/react";
import { CompareRunsModal } from "./CompareRunsModal";
import { renderEval, detail } from "../test-utils";

afterEach(cleanup);

const cfg = (system_prompt: string, skills = [{ name: "secret-leakage-gate", version: 1 }]) => ({
  provider: "openai",
  model: "gpt-4.1",
  system_prompt,
  strategy: "single",
  agent_version: 6,
  skills,
});

const v6 = detail({
  id: "r6",
  agent_version: 6,
  started_at: "2026-05-22T09:14:00.000Z",
  recall: 0.78,
  precision: 0.93,
  citation_accuracy: 0.94,
  invalid_citations: 2,
  cost_usd: 0.21,
  config: cfg("Be strict."),
  results: [{ case_id: "c1", case_name: "stripe-key-leak", case_deleted: false, status: "failed" } as never],
});
const v7 = detail({
  id: "r7",
  agent_version: 7,
  config: { ...cfg("Be strict.\nFlag unused imports as suggestions.", [{ name: "secret-leakage-gate", version: 2 }]), agent_version: 7 },
  results: [{ case_id: "c1", case_name: "stripe-key-leak", case_deleted: false, status: "passed" } as never],
});

describe("CompareRunsModal", () => {
  it("shows older → newer title, cards, prompt diff, skills and flips", () => {
    renderEval(<CompareRunsModal runA={v7} runB={v6} onClose={() => {}} timeZone="UTC" />);
    expect(screen.getByText("Compare runs · v6 → v7")).toBeInTheDocument();
    expect(screen.getByText("78% → 82% ▲4pt")).toBeInTheDocument();
    expect(screen.getByText("93% → 91% ▼2pt")).toBeInTheDocument();
    expect(screen.getByText("94% → 95% ▲1pt")).toBeInTheDocument();
    expect(screen.getByText("0.21 → 0.23 ▲0.02")).toBeInTheDocument();
    expect(screen.getByText("2 → 1")).toBeInTheDocument();
    const added = screen.getByText("Flag unused imports as suggestions.");
    expect(added.closest("[data-line]")).toHaveAttribute("data-line", "added");
    expect(screen.getByText(/Skills: secret-leakage-gate v1 → v2/)).toBeInTheDocument();
    expect(screen.getByText(/stripe-key-leak: failed → passed/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says the prompt is unchanged", () => {
    renderEval(<CompareRunsModal runA={v6} runB={detail({ ...v7, config: cfg("Be strict.") })} onClose={() => {}} />);
    expect(screen.getByText("System prompt unchanged")).toBeInTheDocument();
  });

  it("warns when dataset versions differ", () => {
    renderEval(<CompareRunsModal runA={v6} runB={{ ...v7, dataset_version: "ds-b" }} onClose={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "These runs used different case sets (ds-a… vs ds-b…); deltas are not directly comparable",
    );
  });

  it("renders prompt markup as text", () => {
    const { container } = renderEval(
      <CompareRunsModal runA={v6} runB={{ ...v7, config: cfg("<b>x</b>") }} onClose={() => {}} />,
    );
    expect(screen.getByText("<b>x</b>")).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
  });

  it("shows a dash when cost is unknown and closes on Escape", () => {
    const onClose = vi.fn();
    renderEval(<CompareRunsModal runA={v6} runB={{ ...v7, cost_usd: null }} onClose={onClose} />);
    expect(screen.getByLabelText("Cost unknown: at least one case has no price")).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
