import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, cleanup, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockFetch } from "../../test/render";
import { useOnboardingTour } from "./onboarding";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useOnboardingTour", () => {
  it("refetches on return, so a generation started meanwhile shows (FR-027)", async () => {
    let generating = false;
    mockFetch({ "GET /repos/r1/onboarding": () => ({ tour: null, generating }) });
    // The app's default staleTime: the cached answer is still fresh on return.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    const first = renderHook(() => useOnboardingTour("r1"), { wrapper });
    await waitFor(() => expect(first.result.current.data?.generating).toBe(false));
    first.unmount();

    generating = true;
    const second = renderHook(() => useOnboardingTour("r1"), { wrapper });
    await waitFor(() => expect(second.result.current.data?.generating).toBe(true));
    second.unmount();
    qc.clear();
  });
});
