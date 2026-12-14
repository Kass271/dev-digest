import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import AgentEditorPage from "./page";

let query = "";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "ag1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("../../../components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../../../lib/hooks/agents", () => ({
  useAgents: () => ({ data: [] }),
  useAgent: () => ({ data: { id: "ag1", name: "A", provider: "openai", model: "m", enabled: true } }),
  useUpdateAgent: () => ({ mutate: vi.fn() }),
}));
vi.mock("./_components/AgentEditor/AgentEditor", () => ({
  AgentEditor: ({ tab }: { tab: string }) => <p>tab: {tab}</p>,
}));

afterEach(cleanup);

describe("AgentEditorPage ?tab=", () => {
  it.each([
    ["tab=context", "context"],
    ["tab=bogus", "config"],
  ])("%s opens %s (AC-35)", (search, tab) => {
    query = search;
    render(<AgentEditorPage />);
    expect(screen.getByText(`tab: ${tab}`)).toBeInTheDocument();
  });
});
