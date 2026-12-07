import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../../messages/en/prReview.json";
import { RoleGroupHeader } from "./RoleGroupHeader";

afterEach(cleanup);

describe("RoleGroupHeader", () => {
  it("shows label, description and file count", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <RoleGroupHeader role="tests" count={3} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Tests")).toBeInTheDocument();
    expect(screen.getByText("Tests and fixtures — check they cover the core")).toBeInTheDocument();
    expect(screen.getByText("3 files")).toBeInTheDocument();
  });
  it("uses the singular for one file", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <RoleGroupHeader role="tests" count={1} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("1 file")).toBeInTheDocument();
  });
});
