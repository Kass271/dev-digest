"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { DIFF_ORDER, type DiffOrder } from "../../constants";
import { s } from "./styles";

const OPTIONS: { value: DiffOrder; key: "smartOrder" | "originalOrder" }[] = [
  { value: DIFF_ORDER.smart, key: "smartOrder" },
  { value: DIFF_ORDER.original, key: "originalOrder" },
];

export function OrderToggle({ value, onChange }: { value: DiffOrder; onChange: (v: DiffOrder) => void }) {
  const t = useTranslations("prReview.smartDiff");
  return (
    <div role="group" aria-label={t("orderLabel")} style={s.wrap}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          style={s.btn(value === o.value)}
        >
          {t(o.key)}
        </button>
      ))}
    </div>
  );
}
