/* SkillListPanel — "Skills" h1, AddSkillMenu, search, the card list and its
   loading / error / empty states. Owns the Create drawer. The parent decides
   what selecting a skill does (so it can guard unsaved edits). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkills, useToggleSkill } from "../../../../lib/hooks/skills";
import type { CreateMode } from "../../constants";
import { AddSkillMenu } from "../AddSkillMenu";
import { CreateSkillDrawer } from "../CreateSkillDrawer";
import { SkillCard } from "./_components/SkillCard";
import { filterSkills } from "./helpers";
import { s } from "./styles";

export function SkillListPanel({
  activeId,
  onSelect,
}: {
  activeId?: string;
  /** Called with the skill id when a card is clicked or a skill was just created. */
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("skills");
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const toggle = useToggleSkill();
  const [search, setSearch] = React.useState("");
  const [creating, setCreating] = React.useState<CreateMode | null>(null);

  const list = filterSkills(skills ?? [], search);

  const onCreated = (skill: Skill) => {
    setCreating(null);
    onSelect(skill.id);
  };

  return (
    <>
      {creating && (
        <CreateSkillDrawer initialMode={creating} onClose={() => setCreating(null)} onCreated={onCreated} />
      )}
      <div style={s.head}>
        <div style={s.titleRow}>
          <h1 style={s.h1}>{t("page.heading")}</h1>
          <AddSkillMenu onCreate={setCreating} />
        </div>
        <div style={s.search}>
          <Icon.Search size={13} style={s.searchIcon} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("page.searchPlaceholder")}
            aria-label={t("page.searchPlaceholder")}
            style={s.searchInput}
          />
        </div>
      </div>
      <div style={s.list}>
        {isLoading && (
          <>
            <Skeleton height={92} style={s.skeleton} />
            <Skeleton height={92} style={s.skeleton} />
            <Skeleton height={92} style={s.skeleton} />
          </>
        )}
        {isError && <ErrorState title={t("page.loadErrorTitle")} body={t("page.loadError")} onRetry={() => refetch()} />}
        {!isLoading && !isError && (skills ?? []).length === 0 && (
          <EmptyState
            icon="Sparkles"
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={t("page.empty.cta")}
            onCta={() => setCreating("scratch")}
          />
        )}
        {!isLoading && (skills ?? []).length > 0 && list.length === 0 && (
          <div style={s.noMatch}>{t("page.noMatch", { q: search })}</div>
        )}
        {list.map((sk) => (
          <SkillCard
            key={sk.id}
            skill={sk}
            active={sk.id === activeId}
            onClick={() => onSelect(sk.id)}
            onToggle={(enabled) => toggle.mutate({ id: sk.id, enabled })}
          />
        ))}
      </div>
    </>
  );
}
