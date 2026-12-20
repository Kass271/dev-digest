/* DocText — a repository document as inert, read-only Markdown. */
"use client";

import React from "react";
import { Markdown } from "@devdigest/ui";

export function DocText({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 13.5, overflowWrap: "anywhere" }}>
      <Markdown>{text}</Markdown>
    </div>
  );
}
