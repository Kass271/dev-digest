/* PreviewTab — renders the DRAFT body as inert Markdown, as the reviewing
   agent receives it. No raw HTML (no rehype-raw), no media: an image becomes
   its alt text, so nothing remote is fetched. Links open in a new tab with
   rel="noreferrer noopener" and are plain <a> (never prefetched). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Card } from "@devdigest/ui";
import { DISALLOWED_ELEMENTS } from "./constants";
import { safeUrl } from "./helpers";
import { s } from "./styles";

const COMPONENTS: Components = {
  // An image is shown as its alt text only — no <img>, so no remote fetch.
  img: ({ alt }) => (alt ? <span style={s.imgAlt}>{alt}</span> : null),
  a: ({ href, children }) => (
    <a href={href || undefined} target="_blank" rel="noreferrer noopener" style={s.link}>
      {children}
    </a>
  ),
  pre: ({ children }) => (
    <pre className="mono" style={s.pre}>
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="mono" style={s.code}>
      {children}
    </code>
  ),
};

export function PreviewTab({ body }: { body: string }) {
  const t = useTranslations("skills");
  return (
    <div style={s.wrap}>
      <h2 style={s.h2}>{t("preview.title")}</h2>
      <p style={s.hint}>{t("preview.hint")}</p>
      <Card>
        {body.trim() ? (
          <div className="dd-md" data-testid="skill-preview" style={s.md}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              urlTransform={safeUrl}
              disallowedElements={DISALLOWED_ELEMENTS}
              unwrapDisallowed
              components={COMPONENTS}
            >
              {body}
            </ReactMarkdown>
          </div>
        ) : (
          <p style={s.empty}>{t("preview.empty")}</p>
        )}
      </Card>
    </div>
  );
}
