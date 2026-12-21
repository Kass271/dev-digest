import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, cleanup, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { makeQueryClient, mockFetch } from "../../test/render";
import { evalKeys, useEvalRun } from "./evals";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const RUN = { id: "run1", status: "running" };

describe("useEvalRun", () => {
  it("polls while running, stops on completed and invalidates dependent views", async () => {
    let status = "running";
    const { calls } = mockFetch({ "GET /eval-runs/run1": () => ({ ...RUN, status }) });
    const qc = makeQueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useEvalRun("run1"), { wrapper });
    await waitFor(() => expect(result.current.data?.status).toBe("running"));
    expect(spy).not.toHaveBeenCalled();

    status = "completed";
    await waitFor(() => expect(result.current.data?.status).toBe("completed"), { timeout: 5000 });
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: evalKeys.overview() }));

    const n = calls.length;
    await new Promise((r) => setTimeout(r, 2500));
    expect(calls.length).toBe(n);
  }, 15000);
});
