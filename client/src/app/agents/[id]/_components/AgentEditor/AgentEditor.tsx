/* AgentEditor — agent editor tabs: Config (model + system prompt), Skills
   (attach / order skills) and Context (project documents) and Evals. Later milestones add Stats/CI. Tab state
   lives in ?tab=. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ContextTab } from "@/components/project-context/ContextTab";
import { enabledLinkedSkillIds } from "@/components/project-context/helpers";
import { useContextDraft } from "@/components/project-context/useContextDraft";
import { useAgentSkills, useSkills } from "@/lib/hooks/skills";
import { ConfigTab } from "./_components/ConfigTab";
import { SkillsTab } from "./_components/SkillsTab";
import { EvalsTab } from "./_components/EvalsTab";
import { TABS } from "./constants";
import { s } from "./styles";

export function AgentEditor({ agent, tab, onTab }: { agent: Agent; tab: string; onTab: (t: string) => void }) {
  const t = useTranslations("agents");
  // Owned here, so the Context selection survives switching tabs.
  const { draft, onDraftChange, dirty } = useContextDraft(agent.id);
  const linksQ = useAgentSkills(agent.id);
  const skillsQ = useSkills();
  // Skills whose documents the agent inherits; undefined until both have loaded,
  // so a failed query never reads as "no linked skills".
  const effectiveSkillIds =
    linksQ.data && skillsQ.data ? enabledLinkedSkillIds(linksQ.data, skillsQ.data) : undefined;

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
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "skills" ? (
          <SkillsTab key={agent.id} agent={agent} />
        ) : tab === "evals" ? (
          <EvalsTab key={agent.id} agent={agent} />
        ) : tab === "context" ? (
          <ContextTab
            key={agent.id}
            mode="agent"
            targetId={agent.id}
            draft={draft}
            onDraftChange={onDraftChange}
            effectiveSkillIds={effectiveSkillIds}
          />
        ) : (
          <ConfigTab agent={agent} />
        )}
      </div>
    </div>
  );
}
