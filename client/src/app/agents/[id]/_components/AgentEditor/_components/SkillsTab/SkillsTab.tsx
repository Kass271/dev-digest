/* SkillsTab (Agent Editor) — attach/detach skills with checkboxes, reorder the
   attached ones by native drag AND ↑/↓ buttons, and see the prompt budget.
   Save → POST /agents/:id/skills { skill_ids } (deduped via a Set). */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { SKILL_LIMITS } from "../../../../../../../lib/skills";
import { useAgentSkills, useSetAgentSkills, useSkills } from "../../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../../lib/toast";
import { SkillTypePill } from "../../../../../../../components/skill-type-pill";
import { DRAG_MIME, PER_FILE_STRATEGIES } from "./constants";
import { displayRows, matchesFilter, moveBefore, moveId, skillBudget, toggleId, uniqueIds } from "./helpers";
import { s } from "./styles";

const fmt = (n: number) => n.toLocaleString("en-US");

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const toast = useToast();
  const router = useRouter();
  const skillsQ = useSkills();
  const linksQ = useAgentSkills(agent.id);
  const setSkills = useSetAgentSkills();
  const [filter, setFilter] = React.useState("");
  const [dragId, setDragId] = React.useState<string | null>(null);

  // Saved order from the server (links sorted by `order`).
  const savedOrder = React.useMemo(
    () => (linksQ.data ? [...linksQ.data].sort((a, b) => a.order - b.order).map((l) => l.skill_id) : null),
    [linksQ.data],
  );
  // Local edit; null = untouched (follow the server).
  const [edited, setEdited] = React.useState<string[] | null>(null);
  const order = edited ?? savedOrder ?? [];
  const dirty = edited != null && savedOrder != null && edited.join("|") !== savedOrder.join("|");
  const update = (fn: (o: string[]) => string[]) => setEdited(fn(order));

  if (skillsQ.isLoading || linksQ.isLoading) {
    return (
      <div style={s.wrap}>
        <Skeleton height={24} width={240} />
        <Skeleton height={44} style={s.skeletonRow} />
        <Skeleton height={44} style={s.skeletonRow} />
      </div>
    );
  }
  if (skillsQ.isError || linksQ.isError) {
    return (
      <ErrorState
        body={t("skills.loadError")}
        onRetry={() => {
          void skillsQ.refetch();
          void linksQ.refetch();
        }}
      />
    );
  }

  const skills = skillsQ.data ?? [];
  if (skills.length === 0) {
    return (
      <EmptyState
        icon="Sparkles"
        title={t("skills.emptyTitle")}
        body={t("skills.emptyBody")}
        cta={t("skills.emptyCta")}
        onCta={() => router.push("/skills")}
      />
    );
  }

  const rows = displayRows(skills, order).filter((sk) => matchesFilter(sk, filter));
  const budget = skillBudget(skills, order);
  const tooMany = order.length > SKILL_LIMITS.MAX_SKILLS_PER_AGENT;
  const perFile = PER_FILE_STRATEGIES.includes(agent.strategy);

  const save = () =>
    setSkills.mutate(
      { agentId: agent.id, skillIds: uniqueIds(order) },
      {
        onSuccess: ({ agent: saved }) => {
          setEdited(null);
          toast.success(t("skills.saved", { version: saved.version }));
        },
      },
    );

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {t("skills.enabledCount", { linked: order.length, total: skills.length })}
        </Badge>
        <div style={s.filter}>
          <Icon.Search size={13} style={s.filterIcon} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("skills.filterPlaceholder")}
            aria-label={t("skills.filterPlaceholder")}
            style={s.filterInput}
          />
        </div>
      </div>
      <p style={s.hint}>{t("skills.orderHint")}</p>

      <ul style={s.list} aria-label={t("skills.title")}>
        {rows.length === 0 && <li style={s.noMatch}>{t("skills.noMatch", { q: filter })}</li>}
        {rows.map((sk) => {
          const on = order.includes(sk.id);
          const idx = order.indexOf(sk.id);
          return (
            <li
              key={sk.id}
              data-testid={`agent-skill-${sk.id}`}
              draggable={on}
              onDragStart={(e) => {
                setDragId(sk.id);
                e.dataTransfer?.setData(DRAG_MIME, sk.id);
              }}
              onDragOver={(e) => {
                if (on && dragId) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = e.dataTransfer?.getData(DRAG_MIME) || dragId;
                if (from && on) update((o) => moveBefore(o, from, sk.id));
                setDragId(null);
              }}
              onDragEnd={() => setDragId(null)}
              style={s.row(on, dragId === sk.id)}
            >
              <span title={on ? t("skills.drag") : undefined} style={s.grip(on)}>
                <Icon.Menu size={14} />
              </span>
              <Checkbox
                checked={on}
                ariaLabel={t("skills.attach", { name: sk.name })}
                onChange={() => update((o) => toggleId(o, sk.id))}
              />
              <span className="mono" style={s.name}>
                {sk.name}
              </span>
              {!sk.enabled && <span style={s.disabledHint}>{t("skills.disabledHint")}</span>}
              <SkillTypePill type={sk.type} />
              {on && (
                <span style={s.moveBtns}>
                  <Button
                    kind="tertiary"
                    size="sm"
                    icon="ArrowUp"
                    aria-label={t("skills.moveUp", { name: sk.name })}
                    title={t("skills.moveUp", { name: sk.name })}
                    disabled={idx === 0}
                    onClick={() => update((o) => moveId(o, sk.id, -1))}
                  />
                  <Button
                    kind="tertiary"
                    size="sm"
                    icon="ArrowDown"
                    aria-label={t("skills.moveDown", { name: sk.name })}
                    title={t("skills.moveDown", { name: sk.name })}
                    disabled={idx === order.length - 1}
                    onClick={() => update((o) => moveId(o, sk.id, 1))}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <div style={s.footer} data-testid="skills-budget">
        <div style={s.budget}>
          <Icon.Gauge size={13} />
          <span>
            {t("skills.budget", {
              tokens: fmt(budget.tokens),
              count: budget.count,
              max: SKILL_LIMITS.MAX_SKILLS_PER_AGENT,
              chars: fmt(budget.chars),
              maxChars: fmt(SKILL_LIMITS.MAX_SKILLS_PROMPT_CHARS),
            })}
            {perFile && <> {t("skills.mapReduce")}</>}
          </span>
        </div>
        {budget.overChars && (
          <div role="alert" style={s.warn}>
            <Icon.AlertTriangle size={13} />
            {t("skills.overBudget", { maxChars: fmt(SKILL_LIMITS.MAX_SKILLS_PROMPT_CHARS) })}
          </div>
        )}
        {tooMany && (
          <div role="alert" style={s.error}>
            <Icon.AlertOctagon size={13} />
            {t("skills.tooMany", { max: SKILL_LIMITS.MAX_SKILLS_PER_AGENT })}
          </div>
        )}
      </div>

      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={!dirty || tooMany || setSkills.isPending}>
          {setSkills.isPending ? t("skills.saving") : t("skills.save")}
        </Button>
        <Button kind="ghost" onClick={() => setEdited(null)} disabled={!dirty || setSkills.isPending}>
          {t("skills.cancel")}
        </Button>
      </div>
    </div>
  );
}
