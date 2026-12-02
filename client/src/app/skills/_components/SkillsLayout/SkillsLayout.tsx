/* SkillsLayout — Skills Lab 2-column shell: card list (290px) | content. */
"use client";

import React from "react";
import { s } from "./styles";

export function SkillsLayout({ list, children }: { list: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={s.wrap}>
      <aside style={s.list}>{list}</aside>
      <section style={s.main}>{children}</section>
    </div>
  );
}
