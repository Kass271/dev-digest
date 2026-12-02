/* hooks/skills.ts — React Query hooks for the Skills Lab and the Agent Editor
   Skills tab. Keys come from the `skillKeys` factory; every mutation owns its
   invalidation (skill keys + the agents list, which carries `skill_count`). */
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Agent, AgentSkillLink, Skill, SkillDetail } from "@devdigest/shared";
import {
  createSkill,
  deleteSkill,
  getAgent,
  getAgentSkills,
  getSkill,
  getSkillVersion,
  listSkills,
  listSkillVersions,
  restoreSkillVersion,
  setAgentSkills,
  updateSkill,
  type CreateSkillInput,
  type UpdateSkillPatch,
} from "../api";

/** Query-key factory — never hand-type these keys elsewhere. */
export const skillKeys = {
  all: ["skills"] as const,
  list: () => [...skillKeys.all, "list"] as const,
  detail: (id: string) => [...skillKeys.all, "detail", id] as const,
  versions: (id: string) => [...skillKeys.all, "versions", id] as const,
  version: (id: string, v: number) => [...skillKeys.all, "versions", id, v] as const,
  forAgent: (agentId: string) => [...skillKeys.all, "agent", agentId] as const,
};

/** Keys owned by hooks/agents.ts (kept in sync with useAgents / useAgent). */
const AGENTS_LIST_KEY = ["agents"] as const;
const AGENT_DETAIL_PREFIX = ["agent"] as const;
const agentKey = (id: string) => [...AGENT_DETAIL_PREFIX, id] as const;

/** Mutations whose errors are rendered inline opt out of the global error toast. */
const INLINE_ERROR_META = { silentError: true } as const;

function invalidateSkills(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: skillKeys.all });
  qc.invalidateQueries({ queryKey: AGENTS_LIST_KEY });
}

export function useSkills() {
  return useQuery({ queryKey: skillKeys.list(), queryFn: listSkills });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.detail(id ?? ""),
    queryFn: () => getSkill(id!),
    enabled: !!id,
    // A 404 means "deleted": show the not-found state instead of retrying.
    retry: false,
  });
}

/** Imperatively re-fetch a skill (conflict "Reload"), bypassing the cache. */
export function useReloadSkill() {
  const qc = useQueryClient();
  return (id: string) =>
    qc.fetchQuery({ queryKey: skillKeys.detail(id), queryFn: () => getSkill(id), staleTime: 0 });
}

export function useSkillVersions(id: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.versions(id ?? ""),
    queryFn: () => listSkillVersions(id!),
    enabled: !!id,
  });
}

export function useSkillVersion(id: string | null | undefined, version: number | null | undefined) {
  return useQuery({
    queryKey: skillKeys.version(id ?? "", version ?? 0),
    queryFn: () => getSkillVersion(id!, version!),
    enabled: !!id && version != null,
  });
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => createSkill(input),
    meta: INLINE_ERROR_META,
    onSuccess: () => invalidateSkills(qc),
  });
}

export interface UpdateSkillInput {
  id: string;
  patch: UpdateSkillPatch;
}

/** Content edit (Config tab). Errors (409 conflict, name_taken) are shown inline. */
export function useUpdateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateSkillInput) => updateSkill(id, patch),
    meta: INLINE_ERROR_META,
    onSuccess: (saved) => {
      qc.setQueryData<SkillDetail>(skillKeys.detail(saved.id), (prev) =>
        prev ? { ...prev, ...saved } : prev,
      );
      invalidateSkills(qc);
    },
  });
}

/** Enabled toggle — optimistic on the list and the detail, rolled back on error. */
export function useToggleSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => updateSkill(id, { enabled }),
    onMutate: async ({ id, enabled }) => {
      await qc.cancelQueries({ queryKey: skillKeys.list() });
      await qc.cancelQueries({ queryKey: skillKeys.detail(id) });
      const prevList = qc.getQueryData<Skill[]>(skillKeys.list());
      const prevDetail = qc.getQueryData<SkillDetail>(skillKeys.detail(id));
      qc.setQueryData<Skill[]>(skillKeys.list(), (list) =>
        list?.map((sk) => (sk.id === id ? { ...sk, enabled } : sk)),
      );
      qc.setQueryData<SkillDetail>(skillKeys.detail(id), (d) => (d ? { ...d, enabled } : d));
      return { prevList, prevDetail, id };
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx) return;
      qc.setQueryData(skillKeys.list(), ctx.prevList);
      qc.setQueryData(skillKeys.detail(ctx.id), ctx.prevDetail);
    },
    onSettled: () => invalidateSkills(qc),
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteSkill(id),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: skillKeys.detail(id) });
      invalidateSkills(qc);
      // Unlinking bumps every affected agent's version.
      qc.invalidateQueries({ queryKey: AGENT_DETAIL_PREFIX });
    },
  });
}

export function useRestoreSkillVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version, expectedVersion }: { id: string; version: number; expectedVersion: number }) =>
      restoreSkillVersion(id, version, expectedVersion),
    onSuccess: () => invalidateSkills(qc),
  });
}

export function useAgentSkills(agentId: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.forAgent(agentId ?? ""),
    queryFn: () => getAgentSkills(agentId!),
    enabled: !!agentId,
  });
}

/** Replace an agent's ordered skill links; resolves with the re-read agent (new version). */
export function useSetAgentSkills() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ agentId, skillIds }: { agentId: string; skillIds: string[] }) => {
      const links: AgentSkillLink[] = await setAgentSkills(agentId, skillIds);
      const agent: Agent = await getAgent(agentId);
      return { links, agent };
    },
    onSuccess: ({ links, agent }) => {
      qc.setQueryData(skillKeys.forAgent(agent.id), links);
      qc.setQueryData(agentKey(agent.id), agent);
    },
    // Runs on error too: setAgentSkills may have succeeded before getAgent failed,
    // so the caches must never be left stale.
    onSettled: (_data, error, { agentId }) => {
      invalidateSkills(qc);
      if (error) qc.invalidateQueries({ queryKey: agentKey(agentId) });
    },
  });
}
