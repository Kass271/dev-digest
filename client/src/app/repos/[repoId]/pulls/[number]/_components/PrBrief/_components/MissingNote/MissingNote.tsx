"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BriefInputKind } from "@devdigest/shared";
import { s } from "./styles";

/** Names the facts the brief was generated without; renders nothing when none. */
export function MissingNote({ missing }: { missing: BriefInputKind[] }) {
  const t = useTranslations("brief");
  if (missing.length === 0) return null;
  const list = missing.map((kind) => t(`missingKind.${kind}`)).join(", ");
  return <p style={s.note}>{t("missing", { list })}</p>;
}
