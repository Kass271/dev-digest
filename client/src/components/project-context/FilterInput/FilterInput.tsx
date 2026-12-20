/* FilterInput — a text filter with a search icon inside, as in the Skills tab. */
import React from "react";
import { Icon } from "@devdigest/ui";
import { s } from "./styles";

export function FilterInput({
  value,
  onChange,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "aria-label" | "placeholder">) {
  return (
    <div style={s.box}>
      <Icon.Search size={13} style={s.icon} aria-hidden />
      <input {...rest} value={value} onChange={(e) => onChange(e.target.value)} style={s.input} />
    </div>
  );
}
