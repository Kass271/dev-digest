/* useSkillDraft — the skill editor's unsaved draft. Lives in SkillEditor so
   switching tabs (Config ↔ Preview ↔ …) never loses edits. `base` is the
   server state the draft was started from; its version is the
   `expected_version` sent on save (optimistic concurrency). */
"use client";

import React from "react";
import type { Skill, SkillType } from "@devdigest/shared";
import type { UpdateSkillPatch } from "../../../../../lib/api";

export interface SkillDraftFields {
  name: string;
  description: string;
  type: SkillType;
  body: string;
}

export interface SkillBase extends SkillDraftFields {
  id: string;
  version: number;
}

export interface SkillDraft {
  base: SkillBase;
  fields: SkillDraftFields;
  versionNote: string;
  dirty: boolean;
  bodyDirty: boolean;
  set: <K extends keyof SkillDraftFields>(key: K, value: SkillDraftFields[K]) => void;
  setVersionNote: (v: string) => void;
  /** Discard edits (Cancel). */
  reset: () => void;
  /** Adopt a new server state and clear the draft (after save / reload). */
  rebase: (skill: Skill) => void;
  /** Save payload: only changed fields, the note when the body changed, and expected_version. */
  patch: () => UpdateSkillPatch;
}

const toBase = (sk: Skill): SkillBase => ({
  id: sk.id,
  version: sk.version,
  name: sk.name,
  description: sk.description,
  type: sk.type,
  body: sk.body,
});

const FIELD_KEYS: (keyof SkillDraftFields)[] = ["name", "description", "type", "body"];

/** Pure: the PUT body for a draft against its base. */
export function buildPatch(base: SkillBase, fields: SkillDraftFields, versionNote: string): UpdateSkillPatch {
  const patch: UpdateSkillPatch = { expected_version: base.version };
  for (const k of FIELD_KEYS) {
    if (fields[k] !== base[k]) (patch as Record<string, unknown>)[k] = fields[k];
  }
  if (patch.body !== undefined && versionNote.trim()) patch.version_note = versionNote.trim();
  return patch;
}

export function useSkillDraft(skill: Skill): SkillDraft {
  const [base, setBase] = React.useState<SkillBase>(() => toBase(skill));
  const [fields, setFields] = React.useState<SkillDraftFields>(() => toBase(skill));
  const [versionNote, setVersionNote] = React.useState("");

  const dirty = FIELD_KEYS.some((k) => fields[k] !== base[k]);
  const bodyDirty = fields.body !== base.body;

  // Server state moved on (restore, toggle refetch, another tab): adopt it
  // while the user has no edits; keep the draft (and its old base) otherwise,
  // so a later save conflicts instead of silently overwriting.
  const serverKey = `${skill.id}:${skill.version}:${skill.updated_at ?? ""}:${skill.name}:${skill.type}`;
  const [syncedKey, setSyncedKey] = React.useState(serverKey);
  if (serverKey !== syncedKey) {
    setSyncedKey(serverKey);
    if (!dirty) {
      setBase(toBase(skill));
      setFields(toBase(skill));
    }
  }

  return {
    base,
    fields,
    versionNote,
    dirty,
    bodyDirty,
    set: (key, value) => setFields((f) => ({ ...f, [key]: value })),
    setVersionNote,
    reset: () => {
      setFields(base);
      setVersionNote("");
    },
    rebase: (sk) => {
      setBase(toBase(sk));
      setFields(toBase(sk));
      setVersionNote("");
    },
    patch: () => buildPatch(base, fields, versionNote),
  };
}
