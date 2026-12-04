/* AddSkillMenu — "Add Skill" dropdown in design order. URL import and the
   community search are not built yet: shown disabled with "coming soon". */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown } from "@devdigest/ui";
import type { CreateMode } from "../../constants";

export function AddSkillMenu({ onCreate }: { onCreate: (mode: CreateMode) => void }) {
  const t = useTranslations("skills");
  const soon = t("page.menu.comingSoon");
  return (
    <Dropdown
      width={250}
      align="right"
      trigger={
        <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown" aria-haspopup="menu">
          {t("page.addSkill")}
        </Button>
      }
      items={[
        { label: t("page.menu.fromFile"), icon: "Upload", onClick: () => onCreate("file") },
        { label: t("page.menu.fromUrl"), icon: "Link", hint: soon, disabled: true },
        { label: t("page.menu.community"), icon: "Globe", hint: soon, disabled: true },
        { divider: true },
        { label: t("page.menu.fromScratch"), icon: "Edit", onClick: () => onCreate("scratch") },
      ]}
    />
  );
}
