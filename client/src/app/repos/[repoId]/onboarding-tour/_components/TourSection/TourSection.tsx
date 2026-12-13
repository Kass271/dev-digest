"use client";

import React from "react";
import { Icon, type IconName } from "@devdigest/ui";
import type { OnboardingSectionId } from "@devdigest/shared";
import { s } from "./styles";

/** One collapsible tour section; open on load. */
export function TourSection({
  id,
  icon,
  title,
  children,
}: {
  id: OnboardingSectionId;
  icon: IconName;
  title: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(true);
  const bodyId = `${id}-body`;
  const I = Icon[icon];

  return (
    <section id={id} style={s.card}>
      <h2 style={s.heading}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          style={s.toggle}
          onClick={() => setOpen((v) => !v)}
        >
          <span style={s.tile}>
            <I size={15} />
          </span>
          <span style={s.title}>{title}</span>
          <Icon.ChevronDown size={16} style={s.chevron(open)} />
        </button>
      </h2>
      <div id={bodyId} hidden={!open} style={s.body}>
        {children}
      </div>
    </section>
  );
}
