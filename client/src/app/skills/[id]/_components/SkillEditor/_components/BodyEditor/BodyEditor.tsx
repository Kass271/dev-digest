/* BodyEditor — `<name>.md` header, "unsaved" badge, chars / 20,000 and
   ~tokens counters, and a line-numbered monospace textarea (height 460). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import { SKILL_LIMITS } from "../../../../../../../lib/skills";
import { estimateTokens } from "../../../../../../../lib/skills";
import { s, LINE_HEIGHT } from "./styles";

export function BodyEditor({
  filename,
  value,
  onChange,
  dirty,
}: {
  filename: string;
  value: string;
  onChange: (v: string) => void;
  dirty: boolean;
}) {
  const t = useTranslations("skills");
  const lineCount = value.split("\n").length;
  const over = value.length > SKILL_LIMITS.BODY_MAX_CHARS;
  return (
    <div style={s.frame}>
      <div style={s.header}>
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filename}>
          {filename}
        </span>
        {dirty && <Badge color="var(--text-muted)">{t("body.unsaved")}</Badge>}
        <span className="mono tnum" data-testid="body-chars" style={s.counter(over)}>
          {t("body.chars", {
            count: value.length.toLocaleString("en-US"),
            max: SKILL_LIMITS.BODY_MAX_CHARS.toLocaleString("en-US"),
          })}
        </span>
        <span className="mono tnum" style={s.tokens}>
          {t("body.tokens", { count: estimateTokens(value).toLocaleString("en-US") })}
        </span>
      </div>
      <div style={s.scroll}>
        <div style={s.grid}>
          <div aria-hidden className="mono tnum" style={s.gutter}>
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <textarea
            aria-label={t("body.label")}
            className="mono"
            spellCheck={false}
            wrap="off"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            style={{ ...s.textarea, height: lineCount * LINE_HEIGHT + 4 }}
          />
        </div>
      </div>
    </div>
  );
}
