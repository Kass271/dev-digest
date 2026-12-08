/**
 * Read models the domain works with — only the fields the MCP uses. They are
 * owned here (the inner layer); the HTTP adapter (`api/schemas.ts`) parses API
 * responses into shapes that satisfy them, enforced by
 * `DevDigestApi implements ReviewApiPort` at compile time.
 */

export type Severity = 'CRITICAL' | 'WARNING' | 'SUGGESTION';

export interface Agent {
  id: string;
  name: string;
  description?: string | null | undefined;
  provider: string;
  model: string;
  enabled: boolean;
}

export interface Repo {
  id: string;
  /** "owner/name" */
  full_name: string;
}

export interface PrMeta {
  id: string;
  number: number;
  title: string;
  status: string;
  head_sha: string;
}

export interface StartedRun {
  run_id: string;
  agent_id: string | null;
  agent_name: string | null;
}

export interface StartRunResult {
  runs: StartedRun[];
}

export interface ActiveRun {
  run_id: string;
  agent_id: string | null;
  agent_name: string | null;
  ran_at: string | null;
}

export interface RunSummary {
  run_id: string;
  agent_id: string | null;
  agent_name: string | null;
  status: string | null;
  findings_count: number | null;
  ran_at: string | null;
  score: number | null;
}

export interface Finding {
  severity: Severity;
  category: string;
  title: string;
  file: string;
  start_line: number;
  end_line: number;
  rationale: string;
  confidence: number;
  dismissed_at?: string | null | undefined;
}

export interface Review {
  run_id: string | null;
  agent_id: string | null;
  agent_name?: string | null | undefined;
  kind: string;
  verdict: string | null;
  score: number | null;
  findings: Finding[];
}

export interface Convention {
  rule: string;
  evidence_path: string;
  confidence: number;
  accepted: boolean;
}

/** GET /pulls/:id/blast — callers and endpoints a PR's changed symbols reach. */
export interface BlastCaller {
  name: string;
  file: string;
  line: number;
}
export interface Blast {
  changed_symbols: { name: string; file: string; kind: string }[];
  downstream: { symbol: string; callers: BlastCaller[]; endpoints_affected: string[]; crons_affected: string[] }[];
  impacted_endpoints: string[];
  degraded: boolean;
  reason: string | null;
  summary: string;
}
