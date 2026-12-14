/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count) and, when open, its parsed lines plus any outdated comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { parsePatch, type Line } from "../helpers";
import {
  buildThreads,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
} from "../comments";
import { anchorAnnotations, annotationsForFile, type DiffAnnotation } from "../annotations";
import { s, chevronFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";

/** Threads anchored to a given parsed line (RIGHT=new, LEFT=old). */
function threadsForLine(ln: Line, matched: Map<string, CommentThread[]>): CommentThread[] {
  if (matched.size === 0) return [];
  const out: CommentThread[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

/** A file (and optionally a new-side line) to bring into view, from the URL. */
export interface DiffTarget {
  path: string;
  line?: number;
}

export function FileCard({
  file,
  commenting,
  annotations,
  target,
}: {
  target?: DiffTarget;
  file: PrFile;
  commenting?: DiffCommentApi;
  annotations?: DiffAnnotation[];
}) {
  const t = useTranslations("shell");
  const fileAnns = React.useMemo(() => annotationsForFile(annotations, file.path), [annotations, file.path]);
  const isTarget = target?.path === file.path;
  const targetLine = isTarget ? target?.line : undefined;
  const cardRef = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(
    isTarget ||
      fileAnns.length > 0 || (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);
  const hasTargetLine =
    targetLine !== undefined && lines.some((ln) => ln.kind !== "del" && ln.newNo === targetLine);
  React.useEffect(() => {
    if (!isTarget) return;
    setOpen(true);
    // A rendered target line scrolls itself (CodeLine); otherwise show the file.
    if (!hasTargetLine) cardRef.current?.scrollIntoView?.({ block: "start" });
  }, [isTarget, hasTargetLine, lines.length]);
  const { byLine, unanchored } = React.useMemo(() => {
    const rendered = new Set<number>();
    for (const ln of lines) if (ln.kind !== "del" && ln.kind !== "hunk" && ln.newNo !== undefined) rendered.add(ln.newNo);
    return anchorAnnotations(fileAnns, rendered);
  }, [fileAnns, lines]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    const renderedKeys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) renderedKeys.add(k);
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, lines]);

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div ref={cardRef} style={isTarget ? s.fileCardTarget : s.fileCard} aria-current={isTarget ? "true" : undefined}>
      <div onClick={() => setOpen((o) => !o)} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filePath}>
          {file.path}
        </span>
        <span className="mono tnum" style={s.fileStat}>
          <span style={s.addText}>+{file.additions}</span>{" "}
          <span style={s.delText}>−{file.deletions}</span>
        </span>
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </div>
      {open && (
        <div style={s.fileBody}>
          {lines.length === 0 ? (
            <div style={s.noDiff}>{t("diffViewer.noDiffText")}</div>
          ) : (
            lines.map((ln, i) => (
              <CodeLine
                key={i}
                ln={ln}
                path={file.path}
                threads={threadsForLine(ln, matched)}
                commenting={commenting}
                annotations={fileAnns}
                highlighted={targetLine !== undefined && ln.kind !== "del" && ln.newNo === targetLine}
                below={ln.newNo !== undefined && ln.kind !== "del" ? byLine.get(ln.newNo) : undefined}
              />
            ))
          )}
          {unanchored.map((a) => (
            <div key={a.id} style={s.annotationRail}>
              {a.render()}
            </div>
          ))}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
        </div>
      )}
    </div>
  );
}
