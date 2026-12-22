/* Test-only helpers for the eval display components. */
import React from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalRunDetail, EvalRunSummary } from "@devdigest/shared";
import evalUi from "../../../messages/en/evalUi.json";

export function renderEval(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ evalUi }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

export function summary(over: Partial<EvalRunSummary> = {}): EvalRunSummary {
  return {
    id: "r1",
    agent_id: "a1",
    agent_name: "Security agent",
    scope: "all",
    status: "completed",
    started_at: "2026-05-29T09:14:00.000Z",
    finished_at: "2026-05-29T09:20:00.000Z",
    agent_version: 7,
    provider: "openai",
    model: "gpt-4.1",
    dataset_version: "ds-a",
    cases_total: 5,
    cases_done: 5,
    cases_passed: 3,
    cases_errored: 0,
    trials: 1,
    recall: 0.82,
    precision: 0.91,
    citation_accuracy: 0.95,
    invalid_citations: 1,
    cost_usd: 0.23,
    duration_ms: 1000,
    error: null,
    ...over,
  };
}

export function detail(over: Partial<EvalRunDetail> = {}): EvalRunDetail {
  return {
    ...summary(),
    config: {
      provider: "openai",
      model: "gpt-4.1",
      system_prompt: "Be strict.",
      strategy: "single",
      agent_version: 7,
      skills: [],
    },
    results: [],
    ...over,
  };
}
