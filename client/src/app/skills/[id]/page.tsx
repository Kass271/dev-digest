/* /skills/:id — Skills Lab editor (S2). Left skill list + header + tabbed
   SkillEditor; the tab lives in ?tab= (config | preview | stats | versions).
   In-app skill-card clicks confirm before discarding unsaved edits (the App
   Router has no general route-blocking API; reload/close use beforeunload). */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "../../../components/app-shell";
import { ApiError } from "../../../lib/api";
import { useSkill } from "../../../lib/hooks/skills";
import { SkillsLayout } from "../_components/SkillsLayout";
import { SkillListPanel } from "../_components/SkillListPanel";
import { DEFAULT_SKILL_TAB, SKILL_TABS, type SkillTab } from "../constants";
import { SkillEditor } from "./_components/SkillEditor";
import { SkillHeader } from "./_components/SkillHeader";

const isSkillTab = (v: string | null): v is SkillTab => SKILL_TABS.includes(v as SkillTab);

export default function SkillEditorPage() {
  const t = useTranslations("skills");
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { data: skill, isLoading, isError, error, refetch } = useSkill(id);
  const [dirty, setDirty] = React.useState(false);

  const rawTab = search.get("tab");
  const tab: SkillTab = isSkillTab(rawTab) ? rawTab : DEFAULT_SKILL_TAB;
  const setTab = (next: SkillTab) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    router.replace(`/skills/${id}?${sp.toString()}`);
  };

  const confirmLeave = () => !dirty || window.confirm(t("editor.leaveConfirm"));
  const onSelect = (next: string) => {
    if (next === id || !confirmLeave()) return;
    setDirty(false);
    router.push(`/skills/${next}?tab=${tab}`);
  };

  const notFound = error instanceof ApiError && error.status === 404;
  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    { label: skill?.name ?? t("detail.crumbSkill") },
  ];

  let content: React.ReactNode;
  if (notFound) {
    content = (
      <EmptyState
        icon="Sparkles"
        title={t("detail.notFound.title")}
        body={t("detail.notFound.body")}
        cta={t("detail.back")}
        onCta={() => router.push("/skills")}
      />
    );
  } else if (isError) {
    content = (
      <ErrorState
        title={t("detail.loadErrorTitle")}
        body={error instanceof ApiError ? error.message : t("detail.loadError")}
        onRetry={() => refetch()}
      />
    );
  } else if (isLoading || !skill) {
    content = (
      <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
        <Skeleton height={24} width={240} />
        <Skeleton height={200} />
      </div>
    );
  } else {
    content = (
      <>
        <SkillHeader skill={skill} />
        <SkillEditor
          key={skill.id}
          skill={skill}
          tab={tab}
          onTab={setTab}
          onDirtyChange={setDirty}
          onDeleted={() => {
            setDirty(false);
            router.push("/skills");
          }}
        />
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <SkillsLayout list={<SkillListPanel activeId={id} onSelect={onSelect} />}>{content}</SkillsLayout>
    </AppShell>
  );
}
