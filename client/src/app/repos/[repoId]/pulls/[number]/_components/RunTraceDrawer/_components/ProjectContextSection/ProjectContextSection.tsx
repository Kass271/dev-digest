/* ProjectContextSection — the project documents one run sent (one expandable
   row each, with the exact text) and the ones it skipped. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, Modal } from "@devdigest/ui";
import type { ProjectContextTrace } from "@devdigest/shared";
import { fmt } from "@/lib/project-context";
import { s } from "../../styles";
import { PromptModalBody } from "../PromptModalBody";

type IncludedDoc = ProjectContextTrace["included"][number];

const styles = {
  wrap: { marginBottom: 8 },
  head: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8 },
  sha: { fontSize: 12, color: "var(--text-muted)" },
  toggle: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    width: "100%",
    padding: "8px 12px",
    border: "none",
    background: "transparent",
    color: "inherit",
    textAlign: "left",
    cursor: "pointer",
  },
  path: { fontSize: 12.5, wordBreak: "break-all" },
  meta: { fontSize: 12, color: "var(--text-muted)" },
  actions: { padding: "8px 12px", borderTop: "1px solid var(--border)" },
  skipped: { margin: "4px 0 0", paddingLeft: 18, fontSize: 12, color: "var(--text-secondary)" },
} satisfies Record<string, React.CSSProperties>;

function DocRow({ doc }: { doc: IncludedDoc }) {
  const t = useTranslations("runs");
  const [open, setOpen] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const via = [
    ...(doc.via_agent ? [t("trace.projectContext.viaAgent")] : []),
    ...doc.via_skills.map((name) => t("trace.projectContext.viaSkill", { name })),
  ].join(" · ");
  return (
    <div style={s.promptRow}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={doc.path}
        onClick={() => setOpen((o) => !o)}
        style={styles.toggle}
      >
        {open ? <Icon.ChevronDown size={12} /> : <Icon.ChevronRight size={12} />}
        <span className="mono" style={styles.path}>
          {doc.path}
        </span>
        <span className="tnum" style={styles.meta}>
          {t("trace.projectContext.tokens", { tokens: fmt(doc.tokens) })}
        </span>
        <span style={styles.meta}>{via}</span>
      </button>
      {open && (
        <>
          <pre className="mono" style={s.promptPre}>
            {doc.sent_text}
          </pre>
          <div style={styles.actions}>
            <Button kind="secondary" size="sm" icon="ExternalLink" onClick={() => setFull(true)}>
              {t("trace.projectContext.openFull")}
            </Button>
          </div>
        </>
      )}
      {full && (
        <Modal width={1200} title={doc.path} onClose={() => setFull(false)}>
          <PromptModalBody text={doc.sent_text} />
        </Modal>
      )}
    </div>
  );
}

export function ProjectContextSection({ context }: { context: ProjectContextTrace }) {
  const t = useTranslations("runs");
  return (
    <div style={styles.wrap}>
      <div style={styles.head}>
        <span style={s.promptLabel}>{t("trace.projectContext.title")}</span>
        {context.commit_sha && (
          <span className="mono" style={styles.sha}>
            {context.commit_sha.slice(0, 7)}
          </span>
        )}
      </div>
      {context.included.map((doc) => (
        <DocRow key={doc.path} doc={doc} />
      ))}
      {context.skipped.length > 0 && (
        <>
          <span style={styles.meta}>{t("trace.projectContext.skipped")}</span>
          <ul style={styles.skipped}>
            {context.skipped.map((sk) => (
              <li key={sk.path}>
                {t("trace.projectContext.skippedItem", {
                  path: sk.path,
                  reason: t(`trace.projectContext.reason.${sk.reason}`),
                })}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
