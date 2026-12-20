import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import SkillEditorPage from "./page";

let query = "";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "sk1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("../../../components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/hooks/skills", () => ({
  useSkill: () => ({ data: { id: "sk1", name: "S" } }),
}));
vi.mock("../_components/SkillsLayout", () => ({
  SkillsLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../_components/SkillListPanel", () => ({ SkillListPanel: () => null }));
vi.mock("./_components/SkillHeader", () => ({ SkillHeader: () => null }));
vi.mock("./_components/SkillEditor", () => ({
  SkillEditor: ({ tab }: { tab: string }) => <p>tab: {tab}</p>,
}));

afterEach(cleanup);

describe("SkillEditorPage ?tab=", () => {
  it.each([
    ["tab=context", "context"],
    ["tab=bogus", "config"],
  ])("%s opens %s (AC-35)", (search, tab) => {
    query = search;
    renderWithProviders(<SkillEditorPage />);
    expect(screen.getByText(`tab: ${tab}`)).toBeInTheDocument();
  });
});
