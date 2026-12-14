import React from "react";
import { Skeleton } from "@devdigest/ui";
import { s } from "./styles";

const LINE_WIDTHS = ["92%", "86%", "74%", "60%"];

/** Placeholder of the two brief cards while loading or generating. */
export function BriefSkeleton() {
  return (
    <div style={s.grid} data-testid="brief-skeleton">
      {[0, 1].map((card) => (
        <div key={card} style={s.card}>
          <Skeleton height={12} width="40%" />
          {LINE_WIDTHS.map((width) => (
            <Skeleton key={width} height={10} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}
