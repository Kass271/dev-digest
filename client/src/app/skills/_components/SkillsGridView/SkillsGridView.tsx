/* SkillsGridView — /skills: header (title, search, Add Skill menu) and a
   full-width grid of SkillCards. Owns the Create drawer; selecting a card or
   creating a skill calls `onSelect` (the page navigates to the editor). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkills, useToggleSkill } from "@/lib/hooks/skills";
import type { CreateMode } from "../../constants";
import { filterSkills } from "../../helpers";
import { AddSkillMenu } from "../AddSkillMenu";
import { CreateSkillDrawer } from "../CreateSkillDrawer";
import { SkillCard } from "../SkillCard";
import { s } from "./styles";

export function SkillsGridView({ onSelect }: { onSelect: (id: string) => void }) {
  const t = useTranslations("skills");
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const toggle = useToggleSkill();
  const [search, setSearch] = React.useState("");
  const [creating, setCreating] = React.useState<CreateMode | null>(null);

  const all = skills ?? [];
  const list = filterSkills(all, search);

  const onCreated = (skill: Skill) => {
    setCreating(null);
    onSelect(skill.id);
  };

  return (
    <div style={s.page}>
      {creating && (
        <CreateSkillDrawer initialMode={creating} onClose={() => setCreating(null)} onCreated={onCreated} />
      )}
      <div style={s.header}>
        <div style={s.headerText}>
          <h1 style={s.h1}>{t("page.heading")}</h1>
          <p style={s.subtitle}>{t("page.subtitle")}</p>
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
        <AddSkillMenu onCreate={setCreating} />
      </div>

      {isLoading && (
        <div style={s.grid}>
          <Skeleton height={120} />
          <Skeleton height={120} />
          <Skeleton height={120} />
        </div>
      )}
      {isError && <ErrorState title={t("page.loadErrorTitle")} body={t("page.loadError")} onRetry={() => refetch()} />}
      {!isLoading && !isError && all.length === 0 && (
        <EmptyState
          icon="Sparkles"
          title={t("page.empty.title")}
          body={t("page.empty.body")}
          cta={t("page.empty.cta")}
          onCta={() => setCreating("scratch")}
        />
      )}
      {!isLoading && all.length > 0 && list.length === 0 && (
        <div style={s.noMatch}>{t("page.noMatch", { q: search })}</div>
      )}
      {list.length > 0 && (
        <div style={s.grid} data-testid="skills-grid">
          {list.map((sk) => (
            <SkillCard
              key={sk.id}
              skill={sk}
              layout="grid"
              onClick={() => onSelect(sk.id)}
              onToggle={(enabled) => toggle.mutate({ id: sk.id, enabled })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
