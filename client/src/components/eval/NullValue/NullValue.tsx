/* NullValue — the "—" placeholder for an unknown metric, with the reason as
   tooltip and accessible name (never a bare dash). */
import React from "react";
import { DASH } from "../helpers";

export function NullValue({ reason }: { reason: string }) {
  return (
    <span title={reason} aria-label={reason} style={{ color: "var(--text-muted)" }}>
      {DASH}
    </span>
  );
}
