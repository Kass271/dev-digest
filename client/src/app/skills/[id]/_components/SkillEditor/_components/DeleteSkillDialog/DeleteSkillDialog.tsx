/* DeleteSkillDialog — confirms deleting a skill, listing the agents it will be
   unlinked from (`used_by`), then calls DELETE /skills/:id. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, Modal } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import { useDeleteSkill } from "../../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../../lib/toast";
import { s } from "./styles";

export function DeleteSkillDialog({
  skill,
  onClose,
  onDeleted,
}: {
  skill: SkillDetail;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("skills");
  const toast = useToast();
  const del = useDeleteSkill();
  const usedBy = skill.used_by ?? [];

  const confirm = () =>
    del.mutate(skill.id, {
      onSuccess: () => {
        toast.success(t("delete.deleted", { name: skill.name }));
        onDeleted();
      },
    });

  return (
    <Modal
      width={480}
      title={t("delete.title", { name: skill.name })}
      subtitle={t("delete.body")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose} disabled={del.isPending}>
            {t("delete.cancel")}
          </Button>
          <Button kind="danger" icon="Trash" onClick={confirm} loading={del.isPending}>
            {del.isPending ? t("delete.deleting") : t("delete.confirm")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        {usedBy.length === 0 ? (
          <p style={s.unused}>{t("delete.unused")}</p>
        ) : (
          <>
            <p style={s.label}>{t("delete.usedBy", { count: usedBy.length })}</p>
            <ul style={s.list}>
              {usedBy.map((a) => (
                <li key={a.agent_id} style={s.item}>
                  <Icon.Cpu size={13} style={s.icon} />
                  {a.name}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
