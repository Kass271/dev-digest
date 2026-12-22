/* Sparkline — tiny inline trend. `null` values break the line. Decorative
   (aria-hidden) unless a `label` is given. */
import React from "react";

export function Sparkline({
  values,
  width = 96,
  height = 28,
  color = "var(--accent)",
  label,
}: {
  values: (number | null)[];
  width?: number;
  height?: number;
  color?: string;
  label?: string;
}) {
  const pad = 3;
  const known = values.filter((v): v is number => v != null);
  const min = Math.min(0, ...known);
  const max = Math.max(1, ...known);
  const x = (i: number) => (values.length <= 1 ? width / 2 : pad + (i * (width - 2 * pad)) / (values.length - 1));
  const y = (v: number) => height - pad - ((v - min) / (max - min || 1)) * (height - 2 * pad);

  const segments: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  values.forEach((v, i) => {
    if (v == null) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else {
      cur.push({ x: x(i), y: y(v) });
    }
  });
  if (cur.length) segments.push(cur);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="sparkline"
    >
      {segments.map((seg, k) =>
        seg.length === 1 ? (
          <circle key={k} cx={seg[0]!.x} cy={seg[0]!.y} r={2} fill={color} />
        ) : (
          <polyline
            key={k}
            points={seg.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke={color}
            strokeWidth={1.75}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ),
      )}
    </svg>
  );
}
