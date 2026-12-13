/* Skill mode pre-save check: would any agent using the skill go over the limit
   with this selection? (own documents ∪ other enabled skills ∪ the draft). A disabled skill reaches no
   agent, so the server does not check any for it. */
"use client";

import type { ProjectContextAttachments, ProjectDocument, SkillDetail } from "@devdigest/shared";
import { useAgentSkillLinksFor } from "@/lib/hooks/project-context";
import { useSkills } from "@/lib/hooks/skills";
import { agentEffective, enabledLinkedSkillIds, overLimit, selectionSize } from "../helpers";

export function useSkillAgentBudget(
  skill: SkillDetail | undefined,
  selected: readonly string[],
  docs: readonly ProjectDocument[],
  attachments: ProjectContextAttachments | undefined,
): { loading: boolean; over: { name: string; chars: number } | null } {
  const agents = skill?.used_by ?? [];
  const linkQueries = useAgentSkillLinksFor(agents.map((a) => a.agent_id));
  const skillsQ = useSkills();
  if (!skill || !skill.enabled) return { loading: false, over: null };

  const loading = skillsQ.isLoading || linkQueries.some((q) => q.isLoading);
  for (const [i, agent] of agents.entries()) {
    const ownPaths = attachments?.agents.find((a) => a.agent_id === agent.agent_id)?.paths ?? [];
    const linked = enabledLinkedSkillIds(linkQueries[i]?.data ?? [], skillsQ.data ?? []);
    const otherSkills = linked.filter((id) => id !== skill.id);
    const paths = agentEffective([...ownPaths, ...selected], otherSkills, attachments?.skills ?? []);
    const { chars } = selectionSize(paths, docs);
    if (overLimit(chars, false)) return { loading, over: { name: agent.name, chars } };
  }
  return { loading, over: null };
}
