import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders, mockFetch, reply } from "../../../../test/render";
import { CreateSkillDrawer } from "./CreateSkillDrawer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATED = {
  id: "s9",
  name: "my-skill",
  description: "",
  type: "custom",
  source: "manual",
  body: "# x",
  enabled: true,
  version: 1,
  needs_vetting: false,
};

function upload(file: File) {
  fireEvent.change(screen.getByTestId("skill-file-input"), { target: { files: [file] } });
}

describe("CreateSkillDrawer", () => {
  it("blocks an invalid slug (no request is sent)", () => {
    const { calls } = mockFetch({ "POST /skills": CREATED });
    renderWithProviders(<CreateSkillDrawer onClose={() => {}} onCreated={() => {}} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bad Name" } });
    fireEvent.change(screen.getByPlaceholderText(/Describe what the reviewer/), { target: { value: "# body" } });
    fireEvent.click(screen.getByText("Create skill"));
    expect(screen.getByText(/Use lowercase letters/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("creates a manual skill from scratch", async () => {
    const { calls } = mockFetch({ "POST /skills": reply(201, CREATED) });
    const onCreated = vi.fn();
    renderWithProviders(<CreateSkillDrawer onClose={() => {}} onCreated={onCreated} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "my-skill" } });
    fireEvent.change(screen.getByPlaceholderText(/Describe what the reviewer/), { target: { value: "# x" } });
    fireEvent.click(screen.getByText("Create skill"));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({
      method: "POST",
      path: "/skills",
      body: { name: "my-skill", type: "custom", body: "# x", source: "manual" },
    });
  });

  it("rejects a .exe file", async () => {
    mockFetch({});
    renderWithProviders(<CreateSkillDrawer initialMode="file" onClose={() => {}} onCreated={() => {}} />);
    upload(new File(["MZ"], "evil.exe", { type: "application/octet-stream" }));
    expect(await screen.findByText("Only .md and .txt files can be imported.")).toBeInTheDocument();
  });

  it("a bad file does not block a valid from-scratch form after switching modes", async () => {
    const { calls } = mockFetch({ "POST /skills": reply(201, CREATED) });
    const onCreated = vi.fn();
    renderWithProviders(<CreateSkillDrawer initialMode="file" onClose={() => {}} onCreated={onCreated} />);
    upload(new File(["MZ"], "evil.exe", { type: "application/octet-stream" }));
    await screen.findByText("Only .md and .txt files can be imported.");
    fireEvent.click(screen.getByText("From scratch"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "my-skill" } });
    fireEvent.change(screen.getByPlaceholderText(/Describe what the reviewer/), { target: { value: "# x" } });
    fireEvent.click(screen.getByText("Create skill"));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({ method: "POST", body: { source: "manual" } });
  });

  it("rejects a file whose text is over 20,000 chars, with the actual length", async () => {
    mockFetch({});
    renderWithProviders(<CreateSkillDrawer initialMode="file" onClose={() => {}} onCreated={() => {}} />);
    upload(new File(["a".repeat(20_001)], "big.md", { type: "text/markdown" }));
    expect(await screen.findByText("This file is 20,001 characters; the limit is 20,000.")).toBeInTheDocument();
  });

  it("derives the name from the first heading and imports as imported_file", async () => {
    const { calls } = mockFetch({
      "POST /skills": reply(201, { ...CREATED, name: "secret-leakage-gate", source: "imported_file" }),
    });
    const onCreated = vi.fn();
    renderWithProviders(<CreateSkillDrawer initialMode="file" onClose={() => {}} onCreated={onCreated} />);
    upload(new File(["intro\n# Secret Leakage Gate\n- no keys"], "gate.md", { type: "text/markdown" }));
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue("secret-leakage-gate"));
    expect(screen.getByText(/Loaded gate\.md/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Import skill"));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(calls[0]?.body).toMatchObject({ name: "secret-leakage-gate", source: "imported_file" });
  });

  it("shows the server's name_taken error inline", async () => {
    mockFetch({
      "POST /skills": reply(409, { error: { code: "name_taken", message: "taken" } }),
    });
    renderWithProviders(<CreateSkillDrawer onClose={() => {}} onCreated={() => {}} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "my-skill" } });
    fireEvent.change(screen.getByPlaceholderText(/Describe what the reviewer/), { target: { value: "# x" } });
    fireEvent.click(screen.getByText("Create skill"));
    expect(await screen.findByText("A skill with this name already exists.")).toBeInTheDocument();
  });
});
