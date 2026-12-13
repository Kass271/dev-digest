/* Test helpers for feature components: intl + React Query + toast providers,
   and a tiny route-table fetch mock (records every call for assertions). */
import React from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi } from "vitest";
import skills from "../../messages/en/skills.json";
import agents from "../../messages/en/agents.json";
import runs from "../../messages/en/runs.json";
import conventions from "../../messages/en/conventions.json";
import shell from "../../messages/en/shell.json";
import common from "../../messages/en/common.json";
import context from "../../messages/en/context.json";
import { ToastProvider } from "../lib/toast";

export const TEST_MESSAGES = { skills, agents, runs, conventions, shell, common, context };

export function renderWithProviders(ui: React.ReactElement, qc = makeQueryClient()) {
  const result = render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={TEST_MESSAGES}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { ...result, qc };
}

export function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

export interface FetchCall {
  method: string;
  path: string;
  body: unknown;
}

interface Reply {
  __reply: true;
  status: number;
  body: unknown;
}

/** A non-200 (or explicit-status) response for `mockFetch` routes. */
export const reply = (status: number, body?: unknown): Reply => ({ __reply: true, status, body });

const isReply = (v: unknown): v is Reply => typeof v === "object" && v !== null && "__reply" in v;

type Handler = (call: FetchCall) => unknown | Promise<unknown>;

/**
 * Stub global fetch. `routes` maps "METHOD /path" → JSON body, a `reply()`,
 * or a handler returning either. Unmatched requests answer 404.
 */
export function mockFetch(routes: Record<string, unknown | Handler>) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    const call: FetchCall = {
      method,
      path: url.pathname,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const route = routes[`${method} ${url.pathname}`];
    let status = 200;
    let body: unknown;
    const out =
      route === undefined
        ? reply(404, { error: { code: "not_found", message: "Not found" } })
        : typeof route === "function"
          ? await (route as Handler)(call)
          : route;
    if (isReply(out)) {
      status = out.status;
      body = out.body;
    } else {
      body = out;
    }
    return new Response(JSON.stringify(body ?? null), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}
