/* Test helper: the tour's real `en` messages around a section component. */
import React from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboarding from "../../../../../messages/en/onboarding.json";

export function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      {ui}
    </NextIntlClientProvider>,
  );
}
