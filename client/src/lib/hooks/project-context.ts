/* hooks/project-context.ts — React Query hooks for Project Context (repository
   Markdown documents attached to agents and skills). Keys come from the
   `projectContextKeys` factory; the save mutations own their invalidation. */
"use client";

import { useCallback } from "react";
import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  AgentContextRow,
  ProjectContextAttachments,
  ProjectDocumentContent,
  ProjectDocumentList,
  SaveContextAttachments,
  SkillContextRow,
} from "@devdigest/shared";
import { api, getAgentSkills } from "../api";
import { skillKeys } from "./skills";

/** Query-key factory — never hand-type these keys elsewhere. */
export const projectContextKeys = {
  all: ["project-context"] as const,
  repo: (repoId: string) => [...projectContextKeys.all, repoId] as const,
  documents: (repoId: string) => [...projectContextKeys.all, repoId, "documents"] as const,
  document: (repoId: string, path: string) => [...projectContextKeys.all, repoId, "document", path] as const,
  attachments: (repoId: string) => [...projectContextKeys.all, repoId, "attachments"] as const,
};

const base = (repoId: string) => `/repos/${repoId}/context`;

export function useProjectDocuments(repoId: string | null | undefined) {
  return useQuery({
    queryKey: projectContextKeys.documents(repoId ?? ""),
    queryFn: () => api.get<ProjectDocumentList>(`${base(repoId!)}/documents`),
    enabled: !!repoId,
    // 404 / 409 repo_not_cloned are states to show, not failures to retry.
    retry: false,
  });
}

export function useProjectDocument(repoId: string | null | undefined, path: string | null | undefined) {
  return useQuery({
    queryKey: projectContextKeys.document(repoId ?? "", path ?? ""),
    queryFn: () =>
      api.get<ProjectDocumentContent>(`${base(repoId!)}/documents/content?path=${encodeURIComponent(path!)}`),
    enabled: !!repoId && !!path,
    retry: false,
  });
}

export function useProjectAttachments(repoId: string | null | undefined) {
  return useQuery({
    queryKey: projectContextKeys.attachments(repoId ?? ""),
    queryFn: () => api.get<ProjectContextAttachments>(`${base(repoId!)}/attachments`),
    enabled: !!repoId,
    retry: false,
  });
}

/** Reload everything cached for one repository's documents (after a re-index). */
export function useInvalidateProjectContext(repoId: string) {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: projectContextKeys.repo(repoId) });
  }, [qc, repoId]);
}

/** Put the saved row into the cached attachments, so it shows before the refetch. */
function cacheAttachments(
  qc: QueryClient,
  repoId: string,
  update: (old: ProjectContextAttachments) => ProjectContextAttachments,
) {
  qc.setQueryData<ProjectContextAttachments>(projectContextKeys.attachments(repoId), (old) => old && update(old));
}

function invalidateRepoContext(qc: QueryClient, repoId: string) {
  qc.invalidateQueries({ queryKey: projectContextKeys.documents(repoId) });
  qc.invalidateQueries({ queryKey: projectContextKeys.attachments(repoId) });
}

/** Replace an agent's attached documents for one repository. Errors are shown inline. */
export function useSaveAgentContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ repoId, agentId, paths }: { repoId: string; agentId: string } & SaveContextAttachments) =>
      api.put<AgentContextRow>(`${base(repoId)}/attachments/agents/${agentId}`, { paths }),
    meta: { silentError: true },
    onSuccess: (row, { repoId, agentId }) => {
      cacheAttachments(qc, repoId, (old) => ({
        ...old,
        agents: [...old.agents.filter((r) => r.agent_id !== agentId), row],
      }));
      invalidateRepoContext(qc, repoId);
    },
  });
}

/** Replace a skill's attached documents for one repository. Errors are shown inline. */
export function useSaveSkillContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ repoId, skillId, paths }: { repoId: string; skillId: string } & SaveContextAttachments) =>
      api.put<SkillContextRow>(`${base(repoId)}/attachments/skills/${skillId}`, { paths }),
    meta: { silentError: true },
    onSuccess: (row, { repoId, skillId }) => {
      cacheAttachments(qc, repoId, (old) => ({
        ...old,
        skills: [...old.skills.filter((r) => r.skill_id !== skillId), row],
      }));
      invalidateRepoContext(qc, repoId);
    },
  });
}

/** Skill links of several agents at once, results in `agentIds` order (shares `useAgentSkills`' cache). */
export function useAgentSkillLinksFor(agentIds: string[]) {
  return useQueries({
    queries: agentIds.map((agentId) => ({
      queryKey: skillKeys.forAgent(agentId),
      queryFn: () => getAgentSkills(agentId),
    })),
  });
}
