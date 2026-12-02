/* CreateSkillDrawer — "From scratch" | "From file". The file is read as text
   in the browser, validated against the server's body limit, and sent with
   source "imported_file" (the server creates it disabled + needs vetting). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Drawer, FormField, SelectInput, Tabs, Textarea, TextInput } from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { SKILL_LIMITS } from "../../../../lib/skills";
import { useCreateSkill } from "../../../../lib/hooks/skills";
import { ApiError } from "../../../../lib/api";
import { useToast } from "../../../../lib/toast";
import { SKILL_TYPE, SKILL_TYPES } from "../../../../lib/skills";
import type { CreateMode } from "../../constants";
import { checkFile, checkText, nameFromHeading, readFileAsText, validateSkillForm, type FileError } from "./helpers";
import { s } from "./styles";

export function CreateSkillDrawer({
  initialMode = "scratch",
  onClose,
  onCreated,
}: {
  initialMode?: CreateMode;
  onClose: () => void;
  onCreated: (skill: Skill) => void;
}) {
  const t = useTranslations("skills");
  const toast = useToast();
  const create = useCreateSkill();
  const [mode, setMode] = React.useState<CreateMode>(initialMode);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState<SkillType>("custom");
  const [body, setBody] = React.useState("");
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [fileError, setFileError] = React.useState<FileError | null>(null);
  const [touched, setTouched] = React.useState(false);

  const errors = validateSkillForm({ name, description, body });
  const fileMissing = mode === "file" && !fileName;
  const invalid = Object.keys(errors).length > 0 || fileMissing || !!fileError;

  const onFile = async (file: File | undefined) => {
    setFileError(null);
    setFileName(null);
    if (!file) return;
    const pre = checkFile(file);
    if (pre) return setFileError(pre);
    let text: string;
    try {
      text = await readFileAsText(file);
    } catch {
      return setFileError({ key: "fileReadFailed" });
    }
    const post = checkText(text);
    if (post) return setFileError(post);
    setFileName(file.name);
    setBody(text);
    if (!name) setName(nameFromHeading(text));
  };

  const submit = () => {
    setTouched(true);
    if (invalid) return;
    create.mutate(
      {
        name,
        description,
        type,
        body,
        source: mode === "file" ? "imported_file" : "manual",
      },
      {
        onSuccess: (skill) => {
          toast.success(t(mode === "file" ? "create.imported" : "create.created", { name: skill.name }));
          onCreated(skill);
        },
      },
    );
  };

  const serverError =
    create.error instanceof ApiError && create.error.code === "name_taken"
      ? t("config.nameTaken")
      : create.error
        ? t("create.failed", { message: create.error.message })
        : null;

  const fieldError = (key: keyof typeof errors) =>
    touched && errors[key]
      ? t(`config.${errors[key]}`, {
          count: key === "body" ? body.length : description.length,
          max: key === "body" ? SKILL_LIMITS.BODY_MAX_CHARS : SKILL_LIMITS.DESCRIPTION_MAX,
        })
      : null;

  const typeOptions = SKILL_TYPES.map((v) => ({ value: v, label: t(SKILL_TYPE[v].labelKey) }));

  return (
    <Drawer
      width={640}
      title={t("create.title")}
      subtitle={t("create.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          {serverError && (
            <span role="alert" style={s.error}>
              {serverError}
            </span>
          )}
          <Button kind="ghost" onClick={onClose}>
            {t("create.cancel")}
          </Button>
          <Button kind="primary" icon="Check" onClick={submit} disabled={create.isPending || (touched && invalid)}>
            {create.isPending ? t("create.creating") : t(mode === "file" ? "create.submitImport" : "create.submit")}
          </Button>
        </div>
      }
    >
      <div style={s.tabs}>
        <Tabs
          pad="0"
          value={mode}
          onChange={(k) => setMode(k as CreateMode)}
          tabs={[
            { key: "scratch", label: t("create.tabs.scratch"), icon: "Edit" },
            { key: "file", label: t("create.tabs.file"), icon: "Upload" },
          ]}
        />
      </div>

      {mode === "file" && (
        <FormField label={t("create.file")} hint={t("create.fileHint", { max: SKILL_LIMITS.BODY_MAX_CHARS.toLocaleString("en-US") })} required>
          <input
            data-testid="skill-file-input"
            type="file"
            accept=".md,.txt,text/markdown,text/plain"
            aria-label={t("create.chooseFile")}
            onChange={(e) => void onFile(e.target.files?.[0])}
            style={s.fileInput}
          />
          {fileError && (
            <div role="alert" style={s.error}>
              {t(`create.${fileError.key}`, {
                count: "count" in fileError ? fileError.count.toLocaleString("en-US") : 0,
                max: SKILL_LIMITS.BODY_MAX_CHARS.toLocaleString("en-US"),
              })}
            </div>
          )}
          {fileName && !fileError && (
            <div style={s.ok}>{t("create.fileLoaded", { file: fileName, count: body.length.toLocaleString("en-US") })}</div>
          )}
          {touched && fileMissing && !fileError && (
            <div role="alert" style={s.error}>
              {t("create.fileMissing")}
            </div>
          )}
        </FormField>
      )}

      <FormField label={t("create.name")} hint={fieldError("name") ?? t("create.nameHint")} required>
        <TextInput
          mono
          aria-label={t("create.name")}
          aria-invalid={touched && !!errors.name}
          value={name}
          onChange={(v) => setName(v.trim())}
          placeholder={t("create.namePlaceholder")}
        />
      </FormField>
      <FormField label={t("create.description")} hint={fieldError("description")}>
        <TextInput
          aria-label={t("create.description")}
          value={description}
          onChange={setDescription}
          placeholder={t("create.descriptionPlaceholder")}
        />
      </FormField>
      <FormField label={t("create.type")}>
        <SelectInput mono={false} value={type} onChange={(v) => setType(v as SkillType)} options={typeOptions} />
      </FormField>
      {(mode === "scratch" || fileName) && (
        <FormField label={t("create.body")} hint={fieldError("body")} required>
          <Textarea mono rows={12} value={body} onChange={setBody} placeholder={t("create.bodyPlaceholder")} />
        </FormField>
      )}
    </Drawer>
  );
}
