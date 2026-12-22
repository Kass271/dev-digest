/* hooks/evals.ts — React Query hooks for the eval pipeline (cases, runs,
   dashboard, overview). Keys come from `evalKeys`; mutations own invalidation. */
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { EvalCaseInput, EvalRunDetail } from "@devdigest/shared";
import {
  createEvalCase,
  createEvalCaseDraft,
  deleteEvalCase,
  getEvalDashboard,
  getEvalOverview,
  getEvalRun,
  listEvalCases,
  runAllEvals,
  startEvalRun,
  updateEvalCase,
} from "../api";
import { EVAL_LIMITS_MIRROR } from "../evals";

export const evalKeys = {
  all: ["evals"] as const,
  cases: (agentId: string) => [...evalKeys.all, "cases", agentId] as const,
  dashboard: (agentId: string, days: number) => [...evalKeys.all, "dashboard", agentId, days] as const,
  dashboardAll: () => [...evalKeys.all, "dashboard"] as const,
  overview: () => [...evalKeys.all, "overview"] as const,
  run: (id: string) => [...evalKeys.all, "run", id] as const,
};

/** Mutations whose errors are rendered inline opt out of the global error toast. */
const INLINE_ERROR_META = { silentError: true } as const;

function invalidateRunData(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: [...evalKeys.all, "cases"] });
  qc.invalidateQueries({ queryKey: evalKeys.dashboardAll() });
  qc.invalidateQueries({ queryKey: evalKeys.overview() });
}

export function useEvalCases(agentId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.cases(agentId ?? ""),
    queryFn: () => listEvalCases(agentId!),
    enabled: !!agentId,
  });
}

export function useEvalDashboard(agentId: string | null | undefined, days: number = EVAL_LIMITS_MIRROR.rangeDaysDefault) {
  return useQuery({
    queryKey: evalKeys.dashboard(agentId ?? "", days),
    queryFn: () => getEvalDashboard(agentId!, days),
    enabled: !!agentId,
  });
}

export function useEvalOverview() {
  return useQuery({ queryKey: evalKeys.overview(), queryFn: getEvalOverview });
}

/** Run detail; polls every 2 s while `running`, then refreshes the dependent views once. */
export function useEvalRun(id: string | null | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: evalKeys.run(id ?? ""),
    queryFn: async () => {
      const was = qc.getQueryData<EvalRunDetail>(evalKeys.run(id!))?.status;
      const run = await getEvalRun(id!);
      // Refresh dependent views once, when the run leaves `running`.
      if (run.status !== "running" && was !== run.status) invalidateRunData(qc);
      return run;
    },
    enabled: !!id,
    refetchInterval: (q) =>
      q.state.data?.status === "running" ? EVAL_LIMITS_MIRROR.pollIntervalMs : false,
  });
}

/** Detail view of a finished run (no polling). */
export function useEvalRunDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...evalKeys.run(id ?? ""), "detail"],
    queryFn: () => getEvalRun(id!),
    enabled: !!id,
  });
}

export function useCreateEvalCase(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EvalCaseInput) => createEvalCase(agentId, input),
    meta: INLINE_ERROR_META,
    onSuccess: () => invalidateRunData(qc),
  });
}

export function useUpdateEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; input: EvalCaseInput }) => updateEvalCase(v.id, v.input),
    meta: INLINE_ERROR_META,
    onSuccess: () => invalidateRunData(qc),
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteEvalCase(id),
    onSuccess: () => invalidateRunData(qc),
  });
}

export function useEvalCaseDraft() {
  return useMutation({
    mutationFn: (findingId: string) => createEvalCaseDraft(findingId),
    meta: INLINE_ERROR_META,
  });
}

export function useStartEvalRun(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (caseIds?: string[] | null) => startEvalRun(agentId, caseIds),
    meta: INLINE_ERROR_META,
    onSuccess: () => invalidateRunData(qc),
  });
}

export function useRunAllEvals() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => runAllEvals(),
    onSuccess: () => invalidateRunData(qc),
  });
}
