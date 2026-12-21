/* api.ts — typed fetch client for the F1 Fastify engine (localhost:3001).
   All hooks build on `apiFetch`. Errors are normalized to ApiError so the
   error-UX taxonomy (toast/inline/full-screen) can branch on status. */

import type {
  Agent,
  AgentSkillLink,
  ConventionAcceptResult,
  ConventionCandidate,
  ConventionUpdate,
  EvalCase,
  EvalCaseDraft,
  EvalCaseInput,
  EvalCaseListItem,
  EvalDashboard,
  EvalOverview,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunSummary,
  PrIntentResponse,
  SmartDiffResponse,
  BlastResponse,
  OnboardingTourResponse,
  PrBriefResponse,
  Skill,
  SkillDetail,
  SkillSource,
  SkillType,
  SkillVersion,
} from "@devdigest/shared";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001";

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        // Only declare a JSON body when one is actually sent — otherwise a
        // body-less POST/PUT (e.g. tour generate, refresh, reindex) trips
        // Fastify's "Body cannot be empty when content-type is application/json".
        ...(init?.body != null ? { "content-type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch (e) {
    // network failure / API down → full-screen error candidate
    throw new ApiError(
      `Cannot reach the DevDigest engine at ${API_BASE}. Is the API running?`,
      0,
      "network_error",
      e
    );
  }

  if (!res.ok) {
    let code: string | undefined;
    let message = `${res.status} ${res.statusText}`;
    let details: unknown;
    try {
      const body = await res.json();
      if (body?.error) {
        code = body.error.code;
        message = body.error.message ?? message;
        details = body.error.details;
      }
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(message, res.status, code, details);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "PUT", body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "PATCH", body: body ? JSON.stringify(body) : undefined }),
  del: <T>(path: string) => apiFetch<T>(path, { method: "DELETE" }),
};

/* ---- Skills (L04) — typed endpoint functions used by hooks/skills.ts ---- */

export interface CreateSkillInput {
  name: string;
  description?: string;
  type: SkillType;
  body: string;
  source?: Extract<SkillSource, "manual" | "imported_file">;
}

export interface UpdateSkillPatch {
  /** Required for content edits; an enabled-only PUT may omit it. */
  expected_version?: number;
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  version_note?: string;
  enabled?: boolean;
}

export const listSkills = () => api.get<Skill[]>("/skills");
export const getSkill = (id: string) => api.get<SkillDetail>(`/skills/${id}`);
export const createSkill = (input: CreateSkillInput) => api.post<Skill>("/skills", input);
export const updateSkill = (id: string, patch: UpdateSkillPatch) => api.put<Skill>(`/skills/${id}`, patch);
export const deleteSkill = (id: string) =>
  api.del<{ ok: boolean; unlinked_agents: number }>(`/skills/${id}`);
export const listSkillVersions = (id: string) => api.get<SkillVersion[]>(`/skills/${id}/versions`);
export const getSkillVersion = (id: string, version: number) =>
  api.get<SkillVersion>(`/skills/${id}/versions/${version}`);
export const restoreSkillVersion = (id: string, version: number, expected_version: number) =>
  api.post<Skill>(`/skills/${id}/versions/${version}/restore`, { expected_version });
export const getAgentSkills = (agentId: string) => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`);
export const setAgentSkills = (agentId: string, skill_ids: string[]) =>
  api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { skill_ids });
export const getAgent = (agentId: string) => api.get<Agent>(`/agents/${agentId}`);

/* ---- Conventions — typed endpoint functions used by hooks/conventions.ts ---- */

/** Scan the repo's clone with the LLM (slow: ~10–60 s). 409 `repo_not_indexed` when not cloned/indexed. */
export const extractConventions = (repoId: string) =>
  api.post<ConventionCandidate[]>(`/repos/${repoId}/conventions/extract`);
export const listConventions = (repoId: string) =>
  api.get<ConventionCandidate[]>(`/repos/${repoId}/conventions`);
export const updateConvention = (id: string, patch: ConventionUpdate) =>
  api.patch<ConventionCandidate>(`/conventions/${id}`, patch);
export const acceptConvention = (id: string) =>
  api.post<ConventionAcceptResult>(`/conventions/${id}/accept`);
export const rejectConvention = (id: string) => api.del<{ ok: true }>(`/conventions/${id}`);

/* ---- PR intent — typed endpoint functions used by hooks/intent.ts ---- */

/** Stored intent for a PR (null until derived) + whether the PR head moved since. */
export const getPrIntent = (prId: string) => api.get<PrIntentResponse>(`/pulls/${prId}/intent`);
/** (Re)derive the intent on demand (one cheap LLM call; `force` skips the server cache). */
export const derivePrIntent = (prId: string, input: { force: boolean }) =>
  api.post<PrIntentResponse>(`/pulls/${prId}/intent`, input);

/* ---- Smart diff — role-grouped files + split hint, used by hooks/smart-diff.ts ---- */

/** Files of a PR grouped by role (core/wiring/tests/config/boilerplate) + split suggestion. */
export const getPrSmartDiff = (prId: string) => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`);

/** Changed symbols of a PR, their callers and affected endpoints (repo-intel, no LLM). */
export const getPrBlast = (prId: string) => api.get<BlastResponse>(`/pulls/${prId}/blast`);

/* ---- Onboarding Tour — used by hooks/onboarding.ts ---- */

/** Stored tour of a repo (`tour: null` until generated), plus the generating / index-changed flags. */
export const getOnboardingTour = (repoId: string) =>
  api.get<OnboardingTourResponse>(`/repos/${repoId}/onboarding`);
/** Generate the tour with the LLM (slow: up to ~2 min). 409 `repo_not_indexed` / `onboarding_in_progress`. */
export const generateOnboardingTour = (repoId: string) =>
  api.post<OnboardingTourResponse>(`/repos/${repoId}/onboarding/generate`);

/* ---- PR Why + Risk Brief — used by hooks/brief.ts ---- */

/** Stored brief of a PR (`brief: null` until generated), plus the stale / generating flags. */
export const getBrief = (prId: string) => api.get<PrBriefResponse>(`/pulls/${prId}/brief`);
/** Generate the brief with one LLM call (slow: up to ~2 min). 409 `brief_in_progress` / `brief_no_files`. */
export const generateBrief = (prId: string) => api.post<PrBriefResponse>(`/pulls/${prId}/brief`);

/* ---- Evals (eval-pipeline IF-1..IF-10) — used by hooks/evals.ts ---- */

export const listEvalCases = (agentId: string) =>
  api.get<EvalCaseListItem[]>(`/agents/${agentId}/eval-cases`);
export const createEvalCase = (agentId: string, input: EvalCaseInput) =>
  api.post<EvalCase>(`/agents/${agentId}/eval-cases`, input);
export const updateEvalCase = (id: string, input: EvalCaseInput) =>
  api.put<EvalCase>(`/eval-cases/${id}`, input);
export const deleteEvalCase = (id: string) => api.del<{ ok: boolean }>(`/eval-cases/${id}`);
export const createEvalCaseDraft = (findingId: string) =>
  api.post<EvalCaseDraft>(`/findings/${findingId}/eval-case-draft`);
export const startEvalRun = (agentId: string, caseIds?: string[] | null) =>
  api.post<EvalRunSummary>(`/agents/${agentId}/eval-runs`, caseIds ? { case_ids: caseIds } : undefined);
export const getEvalDashboard = (agentId: string, days: number) =>
  api.get<EvalDashboard>(`/agents/${agentId}/eval-dashboard?days=${days}`);
export const getEvalRun = (id: string) => api.get<EvalRunDetail>(`/eval-runs/${id}`);
export const getEvalOverview = () => api.get<EvalOverview>("/evals/overview");
export const runAllEvals = () => api.post<EvalRunAllResult>("/evals/run-all");
