/* VersionsTab — version history newest first: note, date, Current badge;
   non-current rows get Diff (read-only modal) and Restore (confirm → creates
   a new version; history is never rewritten). Restore is disabled when that
   body equals the current one, and while the editor draft is dirty. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { SkillDetail, SkillVersion } from "@devdigest/shared";
import { useRestoreSkillVersion, useSkillVersions } from "../../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../../lib/toast";
import { VersionDiff } from "../VersionDiff";
import { s } from "./styles";

export function VersionsTab({ skill, draftDirty }: { skill: SkillDetail; draftDirty: boolean }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const { data: versions, isLoading, isError, refetch } = useSkillVersions(skill.id);
  const restore = useRestoreSkillVersion();
  const [diffOf, setDiffOf] = React.useState<SkillVersion | null>(null);

  const onRestore = (v: SkillVersion) => {
    if (!window.confirm(t("versions.restoreConfirm", { version: v.version }))) return;
    restore.mutate(
      { id: skill.id, version: v.version, expectedVersion: skill.version },
      {
        onSuccess: (saved) =>
          toast.success(t("versions.restored", { version: v.version, newVersion: saved.version })),
      },
    );
  };

  const list = versions ?? [];
  return (
    <div style={s.wrap}>
      {diffOf && (
        <VersionDiff
          fromVersion={diffOf.version}
          fromBody={diffOf.body}
          toVersion={skill.version}
          toBody={skill.body}
          onClose={() => setDiffOf(null)}
        />
      )}
      <div style={s.header}>
        <h2 style={s.h2}>{t("versions.title")}</h2>
        {versions && <Badge color="var(--text-secondary)">{t("versions.count", { count: list.length })}</Badge>}
      </div>
      <p style={s.hint}>{t("versions.hint")}</p>

      {isLoading && (
        <div style={s.list}>
          <Skeleton height={58} />
          <Skeleton height={58} />
        </div>
      )}
      {isError && <ErrorState body={t("versions.loadError")} onRetry={() => refetch()} />}
      <div style={s.list}>
        {list.map((v) => {
          const current = v.version === skill.version;
          const identical = v.body === skill.body;
          const restoreTitle = identical
            ? t("versions.identical")
            : draftDirty
              ? t("versions.dirtyBlocked")
              : undefined;
          return (
            <div key={v.version} data-testid={`version-row-${v.version}`} style={s.row(current)}>
              <span className="mono" style={s.vTag(current)}>
                {t("editor.version", { version: v.version })}
              </span>
              <div style={s.meta}>
                <div style={s.note}>{v.note || t("versions.noNote")}</div>
                <div style={s.date}>{new Date(v.created_at).toLocaleString()}</div>
              </div>
              {current ? (
                <Badge color="var(--ok)" bg="var(--ok-bg)" dot>
                  {t("versions.current")}
                </Badge>
              ) : (
                <div style={s.actions}>
                  <Button kind="ghost" size="sm" icon="Eye" onClick={() => setDiffOf(v)}>
                    {t("versions.diff")}
                  </Button>
                  <Button
                    kind="secondary"
                    size="sm"
                    icon="History"
                    title={restoreTitle}
                    disabled={identical || draftDirty || restore.isPending}
                    onClick={() => onRestore(v)}
                  >
                    {t("versions.restore")}
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
