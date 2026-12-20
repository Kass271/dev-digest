"use client";

import React from "react";
import { Markdown } from "@devdigest/ui";
import { MermaidDiagram } from "@/components/mermaid-diagram";

/** Model-written text: rendered only through the safe Markdown and Mermaid renderers. */
export function ArchitectureBody({ body, diagram }: { body: string; diagram: string | null }) {
  return (
    <div style={{ fontSize: 13.5, color: "var(--text-secondary)", overflowWrap: "anywhere" }}>
      <Markdown>{body}</Markdown>
      {diagram !== null && (
        <div style={{ marginTop: 12 }}>
          <MermaidDiagram chart={diagram} />
        </div>
      )}
    </div>
  );
}
