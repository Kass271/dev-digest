/* SkillEditor — TABS + Tabs + tab switch (like AgentEditor). OWNS the draft,
   so unsaved edits survive tab switches; Preview renders the draft. Guards
   reload/close with `beforeunload` while dirty and reports dirtiness upward
   so the page can confirm in-app skill-card navigation. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import type { SkillTab } from "../../../constants";
import { ConfigTab } from "./_components/ConfigTab";
import { PreviewTab } from "./_components/PreviewTab";
import { StatsTab } from "./_components/StatsTab";
import { VersionsTab } from "./_components/VersionsTab";
import { TABS } from "./constants";
import { useSkillDraft } from "./useSkillDraft";
import { s } from "./styles";

export function SkillEditor({
  skill,
  tab,
  onTab,
  onDirtyChange,
  onDeleted,
}: {
  skill: SkillDetail;
  tab: SkillTab;
  onTab: (t: SkillTab) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("skills");
  const draft = useSkillDraft(skill);
  const { dirty } = draft;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  React.useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const tabs = TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={(k) => onTab(k as SkillTab)} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "config" && <ConfigTab skill={skill} draft={draft} onDeleted={onDeleted} />}
        {tab === "preview" && <PreviewTab body={draft.fields.body} />}
        {tab === "stats" && <StatsTab skill={skill} />}
        {tab === "versions" && <VersionsTab skill={skill} draftDirty={dirty} />}
      </div>
    </div>
  );
}
