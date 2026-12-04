/* ConfigTab — skill metadata + body editor + Save (with expected_version),
   409 conflict banner, Cancel, and the danger-zone Delete. Reads and writes
   the draft owned by SkillEditor. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, FormField, Icon, SelectInput, TextInput, Toggle } from "@devdigest/ui";
import type { SkillDetail, SkillType } from "@devdigest/shared";
import { SKILL_LIMITS, SKILL_TYPE, SKILL_TYPES } from "@/lib/skills";
import { ApiError } from "@/lib/api";
import { useReloadSkill, useToggleSkill, useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import type { SkillDraft } from "../../useSkillDraft";
import { BodyEditor } from "../BodyEditor";
import { DeleteSkillDialog } from "../DeleteSkillDialog";
import { conflictVersion, validateDraft } from "./helpers";
import { s } from "./styles";

export function ConfigTab({
  skill,
  draft,
  onDeleted,
}: {
  skill: SkillDetail;
  draft: SkillDraft;
  onDeleted: () => void;
}) {
  const t = useTranslations("skills");
  const toast = useToast();
  const update = useUpdateSkill();
  const toggle = useToggleSkill();
  const reload = useReloadSkill();
  const [conflict, setConflict] = React.useState<number | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const { fields, base, versionNote } = draft;
  const errors = validateDraft(fields, versionNote, draft.bodyDirty);
  const invalid = Object.keys(errors).length > 0;
  const nextVersion = base.version + 1;

  const errorText = (key: keyof typeof errors, count: number, max: number) =>
    errors[key] ? t(`config.${errors[key]}`, { count: count.toLocaleString("en-US"), max: max.toLocaleString("en-US") }) : null;

  const save = () => {
    if (invalid || !draft.dirty) return;
    const patch = draft.patch();
    const bodyChanged = patch.body !== undefined;
    setSaveError(null);
    update.mutate(
      { id: skill.id, patch },
      {
        onSuccess: (saved) => {
          draft.rebase(saved);
          setConflict(null);
          toast.success(bodyChanged ? t("config.savedAs", { version: saved.version }) : t("config.saved"));
        },
        onError: (err) => {
          const current = conflictVersion(err);
          if (current != null) return setConflict(current);
          if (err instanceof ApiError && err.code === "name_taken") return setSaveError(t("config.nameTaken"));
          setSaveError(t("config.saveFailed", { message: err.message }));
        },
      },
    );
  };

  const doReload = async () => {
    try {
      const fresh = await reload(skill.id);
      draft.rebase(fresh);
      setConflict(null);
      setSaveError(null);
    } catch (err) {
      setSaveError(t("config.saveFailed", { message: err instanceof Error ? err.message : String(err) }));
    }
  };

  const copyAndReload = async () => {
    try {
      await navigator.clipboard?.writeText(fields.body);
      toast.info(t("config.copied"));
    } catch {
      /* clipboard unavailable — still reload */
    }
    await doReload();
  };

  const typeOptions = SKILL_TYPES.map((v) => ({ value: v, label: t(SKILL_TYPE[v].labelKey) }));

  return (
    <div style={s.wrap}>
      {deleting && <DeleteSkillDialog skill={skill} onClose={() => setDeleting(false)} onDeleted={onDeleted} />}

      <div style={s.header}>
        <h2 style={s.h2}>{t("config.title")}</h2>
        <Badge color="var(--text-secondary)" icon="GitCommit">
          {t("editor.version", { version: base.version })}
        </Badge>
        <label style={s.enabledLabel}>
          {t("config.enabled")}
          <Toggle
            on={skill.enabled}
            onChange={(enabled) => toggle.mutate({ id: skill.id, enabled })}
            size={16}
            ariaLabel={t("config.enabled")}
          />
        </label>
      </div>

      {conflict != null && (
        <div role="alert" style={s.conflict}>
          <Icon.AlertTriangle size={15} />
          <span style={s.conflictText}>{t("config.conflict", { version: conflict })}</span>
          <Button size="sm" kind="secondary" icon="RefreshCw" onClick={() => void doReload()}>
            {t("config.conflictReload")}
          </Button>
          <Button size="sm" kind="secondary" icon="Copy" onClick={() => void copyAndReload()}>
            {t("config.conflictCopy")}
          </Button>
        </div>
      )}

      <FormField label={t("config.name")} required hint={errorText("name", 0, SKILL_LIMITS.NAME_MAX)}>
        <TextInput mono aria-label={t("config.name")} value={fields.name} onChange={(v) => draft.set("name", v)} />
      </FormField>
      <FormField
        label={t("config.description")}
        hint={errorText("description", fields.description.length, SKILL_LIMITS.DESCRIPTION_MAX)}
      >
        <TextInput
          aria-label={t("config.description")}
          value={fields.description}
          onChange={(v) => draft.set("description", v)}
        />
      </FormField>
      <FormField label={t("config.type")}>
        <SelectInput
          mono={false}
          ariaLabel={t("config.type")}
          value={fields.type}
          onChange={(v) => draft.set("type", v as SkillType)}
          options={typeOptions}
        />
      </FormField>
      <FormField
        label={t("config.body")}
        required
        hint={errorText("body", fields.body.length, SKILL_LIMITS.BODY_MAX_CHARS) ?? t("config.bodyHint")}
      >
        <BodyEditor
          filename={`${fields.name || skill.name}.md`}
          value={fields.body}
          onChange={(v) => draft.set("body", v)}
          dirty={draft.dirty}
        />
      </FormField>
      {draft.bodyDirty && (
        <FormField
          label={t("config.versionNote")}
          hint={
            errorText("versionNote", versionNote.length, SKILL_LIMITS.VERSION_NOTE_MAX) ??
            t("config.versionNoteHint", { count: versionNote.length, max: SKILL_LIMITS.VERSION_NOTE_MAX })
          }
        >
          <TextInput
            aria-label={t("config.versionNote")}
            value={versionNote}
            onChange={draft.setVersionNote}
            placeholder={t("config.versionNotePlaceholder")}
          />
        </FormField>
      )}

      {saveError && (
        <div role="alert" style={s.saveError}>
          {saveError}
        </div>
      )}
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={!draft.dirty || invalid || update.isPending}>
          {update.isPending ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={draft.reset} disabled={!draft.dirty || update.isPending}>
          {t("config.cancel")}
        </Button>
        <span style={s.snapshotHint}>
          {t.rich("config.snapshotHint", {
            version: nextVersion,
            b: (chunks) => <b style={s.snapshotStrong}>{chunks}</b>,
          })}
        </span>
      </div>

      <div style={s.danger}>
        <div style={s.dangerRow}>
          <div style={s.dangerText}>
            <div style={s.dangerTitle}>{t("config.dangerTitle")}</div>
            <div style={s.dangerBody}>{t("config.dangerBody")}</div>
          </div>
          <Button kind="danger" size="sm" icon="Trash" onClick={() => setDeleting(true)}>
            {t("config.delete")}
          </Button>
        </div>
      </div>
    </div>
  );
}
