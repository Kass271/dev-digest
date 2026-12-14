/* DocumentRow — one attachable document. `doc` is null when an attached
   path no longer exists in the repository. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox, Icon } from "@devdigest/ui";
import type { ProjectDocument } from "@devdigest/shared";
import { estimateDocTokens, fmt } from "@/lib/project-context";
import { s } from "./styles";

/** Reordering controls of a checked row. */
export interface RowReorder {
  /** Position in the selection order. */
  index: number;
  count: number;
  disabled: boolean;
  dragging: boolean;
  /** The Move button (-1 up, 1 down) to give the focus back to after a move. */
  refocus: -1 | 1 | null;
  onRefocused: () => void;
  onMove: (delta: -1 | 1) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}

export function DocumentRow({
  path,
  doc,
  attached,
  onToggle,
  onPreview,
  reorder,
}: {
  path: string;
  doc: ProjectDocument | null;
  attached: boolean;
  onToggle: () => void;
  onPreview: () => void;
  /** Present on checked rows only. */
  reorder?: RowReorder;
}) {
  const t = useTranslations("context");
  const moveRef = React.useRef<HTMLSpanElement>(null);
  const refocus = reorder?.refocus;
  const onRefocused = reorder?.onRefocused;

  // Reordering moves DOM nodes, which drops the focus. A button that reached an
  // end is disabled, so the focus then goes to the row's other Move button.
  React.useLayoutEffect(() => {
    if (!refocus) return;
    const [up, down] = moveRef.current?.querySelectorAll("button") ?? [];
    const [pressed, other] = refocus === -1 ? [up, down] : [down, up];
    (pressed?.disabled ? other : pressed)?.focus();
    onRefocused?.();
  }, [refocus, onRefocused]);

  return (
    <li
      style={s.row(attached, reorder?.dragging)}
      draggable={reorder ? !reorder.disabled : undefined}
      onDragStart={reorder?.onDragStart}
      onDragOver={reorder?.onDragOver}
      onDrop={reorder?.onDrop}
      onDragEnd={reorder?.onDragEnd}
    >
      {reorder && (
        <span title={t("tab.dragHandle")} aria-disabled={reorder.disabled} style={s.grip(reorder.disabled)}>
          <Icon.Menu size={14} />
        </span>
      )}
      <Checkbox checked={attached} ariaLabel={path} onChange={onToggle} />
      <span className="mono" style={s.path}>
        {path}
      </span>
      {!doc && (
        <Badge color="var(--warn)" bg="var(--bg-hover)">
          {t("missing")}
        </Badge>
      )}
      {doc?.source && <span style={s.meta}>{t(`source.${doc.source}`)}</span>}
      {doc && doc.chars != null && (
        <span style={s.meta}>{t("docTokens", { tokens: fmt(estimateDocTokens(doc.chars)) })}</span>
      )}
      {doc && doc.chars == null && <Badge color="var(--warn)">{t("tooLarge")}</Badge>}
      {doc && (
        <Button kind="tertiary" size="sm" aria-label={`${t("tab.preview")} ${path}`} onClick={onPreview}>
          {t("tab.preview")}
        </Button>
      )}
      {reorder && (
        <span ref={moveRef} style={s.moveBtns}>
          <Button
            kind="tertiary"
            size="sm"
            icon="ArrowUp"
            aria-label={t("tab.moveUp", { path })}
            title={t("tab.moveUp", { path })}
            disabled={reorder.disabled || reorder.index === 0}
            onClick={() => reorder.onMove(-1)}
          />
          <Button
            kind="tertiary"
            size="sm"
            icon="ArrowDown"
            aria-label={t("tab.moveDown", { path })}
            title={t("tab.moveDown", { path })}
            disabled={reorder.disabled || reorder.index === reorder.count - 1}
            onClick={() => reorder.onMove(1)}
          />
        </span>
      )}
    </li>
  );
}
