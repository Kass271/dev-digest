import { createHash } from 'node:crypto';
import type { PromptIntent } from '@devdigest/reviewer-core';
import type {
  ConfidenceLevel,
  EvidenceTier,
  IntentDerivation,
  IntentEvidence,
  IntentSource,
  IntentType,
  PrIntentRecord,
  UnresolvedRef,
} from '@devdigest/shared';
import {
  CAP_NO_DESCRIPTION_NO_LINKED,
  CAP_SHORT_DESCRIPTION_NO_LINKED,
  CAP_WEAK_SUMMARY,
  DOC_EXTENSIONS,
  LEVEL_HIGH,
  LEVEL_MEDIUM,
  MAX_BRANCH_CHARS,
  MAX_COMMIT_LINE_CHARS,
  MAX_COMMITS,
  MAX_DESCRIPTION_CHARS,
  MAX_DOC_CHARS,
  MAX_DOCS,
  MAX_EVIDENCE,
  MAX_FILES,
  MAX_ISSUE_BODY_CHARS,
  MAX_ISSUES,
  MAX_ITEM_CHARS,
  MAX_LIST_ITEMS,
  MAX_REF_CHARS,
  MAX_SUMMARY_CHARS,
  MAX_TITLE_CHARS,
  MAX_TOTAL_INPUT_CHARS,
  MAX_UNRESOLVED,
  SHORT_DESCRIPTION_CHARS,
  TIER_RANK,
  TIER_WEIGHTS,
  UNRESOLVED_PENALTY,
  UNRESOLVED_PENALTY_MAX,
  INTENT_PROMPT_VERSION,
} from './constants.js';

/**
 * Pure intent-layer domain: ref extraction, input normalization, cache key,
 * confidence policy. No I/O, no clock. Every regex here runs on author-controlled
 * text, so each is anchored (lookbehind) and uses bounded quantifiers only.
 */

export interface RepoSlug {
  owner: string;
  name: string;
}

// ------------------------------------------------------------------ text utils

/** Remove `<!-- … -->` comments (PR templates) with an indexOf loop; an unclosed one drops the rest. */
export function stripHtmlComments(text: string): string {
  let out = '';
  let pos = 0;
  for (;;) {
    const open = text.indexOf('<!--', pos);
    if (open === -1) return out + text.slice(pos);
    out += text.slice(pos, open);
    const close = text.indexOf('-->', open + 4);
    if (close === -1) return out;
    pos = close + 3;
  }
}

/** A description is "missing" when it is empty once HTML comments are stripped. */
export function isMissingDescription(body: string | null | undefined): boolean {
  if (body == null) return true;
  return stripHtmlComments(body).trim().length === 0;
}

function cap(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) : s;
}

// -------------------------------------------------------------- ref extraction

export interface ExtractedRefs {
  issues: number[];
  docs: string[];
  unresolved: UnresolvedRef[];
}

const URL_RE = /https?:\/\/[^\s<>()[\]"'`]{1,300}/gi;
const SHORT_XREPO_RE = /(?<![\w./-])([\w.-]{1,100})\/([\w.-]{1,100})#(\d{1,7})\b/g;
const HASH_ISSUE_RE = /(?<![\w&/#])#(\d{1,7})\b/g;
const TICKET_RE = /(?<![\w-])([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b/g;
const NOT_TICKET = new Set(['UTF', 'SHA', 'ISO', 'HTTP', 'TLS', 'AES', 'RFC', 'CVE', 'MD', 'X']);
const DOC_RE = new RegExp(
  `(?<![\\w./@:-])((?:\\.{1,2}/)?[\\w.-]{1,100}(?:/[\\w.-]{1,100}){0,10}\\.(?:${DOC_EXTENSIONS.join('|')}))(?![\\w/-])`,
  'gi',
);

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** scheme + host + path only (no userinfo, query or fragment), ≤200 chars. */
export function sanitizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    return cap(`${u.protocol}//${u.host}${u.pathname}`, MAX_REF_CHARS);
  } catch {
    return null;
  }
}

/**
 * Path part of `blob/<ref>/<path>` segments: strips the PR's own branch when the
 * URL starts with it (branch names may contain `/`), else one ref segment.
 */
export function blobPath(refAndPath: string[], branch?: string): string {
  const bSegs = branch ? branch.split('/').filter(Boolean) : [];
  if (
    bSegs.length > 1 &&
    refAndPath.length > bSegs.length &&
    bSegs.every((b, i) => decodeSafe(refAndPath[i]!) === b)
  ) {
    return refAndPath.slice(bSegs.length).join('/');
  }
  return refAndPath.slice(1).join('/');
}

/** Normalize a relative doc path; null when it escapes the repo, has a bad extension or carries control or markup characters. */
export function normalizeDocPath(path: string): string | null {
  let p = path.trim();
  while (p.startsWith('./')) p = p.slice(2);
  if (p.length === 0 || p.length > MAX_REF_CHARS) return null;
  if (p.startsWith('/') || p.startsWith('~') || p.includes('\0') || p.includes('\\')) return null;
  // Paths reach the prompt as source ids: no control characters or markup.
  if (/[\u0000-\u001f\u007f<>]/.test(p)) return null;
  const segs = p.split('/');
  if (segs.some((s) => s === '..' || s === '.' || s === '')) return null;
  const ext = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
  if (!(DOC_EXTENSIONS as readonly string[]).includes(ext)) return null;
  return p;
}

function trimUrlTail(u: string): string {
  let end = u.length;
  while (end > 0 && '.,;:!?'.includes(u[end - 1]!)) end--;
  return u.slice(0, end);
}

const PROCESS_FILE_RE = /^(claude|agents|readme|insights|changelog)\.md$/i;
const SPEC_DIR_RE = /(^|\/)(specs|docs)\//i;
const hintTokens = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

/**
 * Relevance of a linked doc to the PR: +3 basename shares a >=3-char token with the
 * branch/title, +2 under a specs/docs folder, -2 for root-level process files.
 * Pure; used to rank docs before the MAX_DOCS cap.
 */
export function scoreDoc(path: string, hint: Set<string>): number {
  const base = path.split('/').pop() ?? path;
  const stem = base.replace(/\.[^.]*$/, '');
  let score = 0;
  if (hint.size && hintTokens(stem).some((t) => hint.has(t))) score += 3;
  if (SPEC_DIR_RE.test(path)) score += 2;
  if (!path.includes('/') && (PROCESS_FILE_RE.test(base) || /WORKFLOW/i.test(base))) score -= 2;
  return score;
}

/**
 * Extract issue refs, doc paths and unresolved refs from one text. Only same-repo
 * issues and docs are returned as fetchable; everything else is recorded, never fetched.
 * Counts above MAX_ISSUES / MAX_DOCS become `over_limit`.
 *
 * `branch` (the PR's head branch) lets a same-repo `blob/<branch>/<path>` link
 * whose branch contains `/` (e.g. `feature/x`) resolve to the right path; any
 * other ref is assumed to be one segment (a SHA, tag or slash-free branch).
 */
export function extractRefs(text: string, repo: RepoSlug, branch?: string, title?: string): ExtractedRefs {
  const issues: number[] = [];
  const docs: string[] = [];
  const unresolved: UnresolvedRef[] = [];
  const addIssue = (n: number) => {
    if (n > 0 && !issues.includes(n)) issues.push(n);
  };
  const addDoc = (p: string | null) => {
    if (p && !docs.includes(p)) docs.push(p);
  };
  const addUnresolved = (kind: UnresolvedRef['kind'], ref: string) => {
    if (!unresolved.some((u) => u.kind === kind && u.ref === ref)) {
      unresolved.push({ kind, ref: cap(ref, MAX_REF_CHARS) });
    }
  };

  // 1. URLs (and blank them out so ticket keys / paths inside are not re-read).
  const rest = text.replace(URL_RE, (m) => {
    const raw = trimUrlTail(m);
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return ' ';
    }
    const host = url.hostname.toLowerCase();
    if (host === 'github.com' || host === 'www.github.com') {
      const seg = url.pathname.split('/').filter(Boolean);
      const [owner, name, kind] = seg;
      if (owner && name && sameName(owner, repo.owner) && sameName(name, repo.name)) {
        if (kind === 'issues' && seg[3] && /^\d{1,7}$/.test(seg[3])) addIssue(Number(seg[3]));
        else if (kind === 'blob' && seg.length >= 5) {
          // seg[3..] = <ref>/<path>; docs are always read at the PR head SHA, so
          // the ref only matters for where the path starts.
          addDoc(normalizeDocPath(decodeSafe(blobPath(seg.slice(3), branch))));
        }
      } else if (owner && name) {
        addUnresolved('cross_repo', `${owner}/${name}`);
      }
      return ' ';
    }
    const clean = sanitizeUrl(raw);
    if (clean) addUnresolved('external_url', clean);
    return ' ';
  });

  // 2. owner/repo#N
  for (const m of rest.matchAll(SHORT_XREPO_RE)) {
    const [, owner, name, n] = m;
    if (sameName(owner!, repo.owner) && sameName(name!, repo.name)) addIssue(Number(n));
    else addUnresolved('cross_repo', `${owner}/${name}#${n}`);
  }
  const rest2 = rest.replace(SHORT_XREPO_RE, ' ');

  // 3. #N
  for (const m of rest2.matchAll(HASH_ISSUE_RE)) addIssue(Number(m[1]));

  // 4. ticket keys
  for (const m of rest2.matchAll(TICKET_RE)) {
    if (!NOT_TICKET.has(m[1]!)) addUnresolved('ticket_key', `${m[1]}-${m[2]}`);
  }

  // 5. relative doc paths
  for (const m of rest2.matchAll(DOC_RE)) addDoc(normalizeDocPath(m[1]!));

  const keptIssues = issues.slice(0, MAX_ISSUES);
  for (const n of issues.slice(MAX_ISSUES)) addUnresolved('over_limit', `#${n}`);
  const hint = new Set([...hintTokens(branch ?? ''), ...hintTokens(title ?? '')]);
  const ranked = docs
    .map((p, i) => ({ p, i, s: scoreDoc(p, hint) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
  const keptDocs = ranked.slice(0, MAX_DOCS);
  for (const p of ranked.slice(MAX_DOCS)) addUnresolved('over_limit', p);
  return { issues: keptIssues, docs: keptDocs, unresolved: unresolved.slice(0, MAX_UNRESOLVED) };
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Refs of a whole PR: issues from title + body + branch; docs and the rest from the body.
 * Merges and re-applies the limits.
 */
export function collectRefs(
  input: { title: string; body: string | null; branch: string },
  repo: RepoSlug,
): ExtractedRefs {
  const body = extractRefs(stripHtmlComments(input.body ?? ''), repo, input.branch, input.title);
  const head = extractRefs(`${input.title}\n${input.branch}`, repo, input.branch);
  const issues = [...new Set([...body.issues, ...head.issues])];
  const unresolved = [...body.unresolved];
  for (const u of head.unresolved) {
    if (!unresolved.some((x) => x.kind === u.kind && x.ref === u.ref)) unresolved.push(u);
  }
  for (const n of issues.slice(MAX_ISSUES)) {
    if (!unresolved.some((x) => x.kind === 'over_limit' && x.ref === `#${n}`)) {
      unresolved.push({ kind: 'over_limit', ref: `#${n}` });
    }
  }
  return {
    issues: issues.slice(0, MAX_ISSUES),
    docs: body.docs,
    unresolved: unresolved.slice(0, MAX_UNRESOLVED),
  };
}

// ----------------------------------------------------------------- normalization

export interface RawIntentInputs {
  title: string;
  body: string | null;
  branch: string;
  /** Commit messages (full), newest last. */
  commits: string[];
  files: { path: string; additions: number; deletions: number }[];
  issues: { number: number; title: string; state: string; body: string | null }[];
  docs: { path: string; content: string }[];
  unresolved: UnresolvedRef[];
}

export interface NormalizedIntentInputs {
  title: string;
  /** Description with HTML comments stripped; '' when missing. */
  description: string;
  descriptionTruncated: boolean;
  branch: string;
  commits: string[];
  files: { path: string; additions: number; deletions: number }[];
  issues: { number: number; title: string; state: string; body: string; truncated: boolean }[];
  docs: { path: string; content: string; truncated: boolean }[];
  unresolved: UnresolvedRef[];
}

function firstLine(s: string): string {
  const i = s.indexOf('\n');
  return i === -1 ? s : s.slice(0, i);
}

/** Apply every cap, drop volatile ordering, and fit the total budget. Deterministic. */
export function normalizeInputs(raw: RawIntentInputs): NormalizedIntentInputs {
  const stripped = raw.body == null ? '' : stripHtmlComments(raw.body).trim();
  const unresolved: UnresolvedRef[] = [];
  for (const u of raw.unresolved) {
    if (!unresolved.some((x) => x.kind === u.kind && x.ref === u.ref)) {
      unresolved.push({ kind: u.kind, ref: cap(u.ref, MAX_REF_CHARS) });
    }
  }
  unresolved.sort((a, b) => (a.kind + a.ref).localeCompare(b.kind + b.ref));

  const n: NormalizedIntentInputs = {
    title: cap(raw.title.trim(), MAX_TITLE_CHARS),
    description: cap(stripped, MAX_DESCRIPTION_CHARS),
    descriptionTruncated: stripped.length > MAX_DESCRIPTION_CHARS,
    branch: cap(raw.branch.trim(), MAX_BRANCH_CHARS),
    commits: raw.commits
      .slice(0, MAX_COMMITS)
      .map((c) => cap(firstLine(c).trim(), MAX_COMMIT_LINE_CHARS))
      .filter((c) => c.length > 0),
    files: raw.files
      .map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions }))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, MAX_FILES),
    issues: [...raw.issues]
      .sort((a, b) => a.number - b.number)
      .slice(0, MAX_ISSUES)
      .map((i) => {
        const body = (i.body ?? '').trim();
        return {
          number: i.number,
          title: cap(i.title.trim(), MAX_TITLE_CHARS),
          state: i.state,
          body: cap(body, MAX_ISSUE_BODY_CHARS),
          truncated: body.length > MAX_ISSUE_BODY_CHARS,
        };
      }),
    docs: [...raw.docs]
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, MAX_DOCS)
      .map((d) => ({
        path: d.path,
        content: cap(d.content, MAX_DOC_CHARS),
        truncated: d.content.length > MAX_DOC_CHARS,
      })),
    unresolved: unresolved.slice(0, MAX_UNRESOLVED),
  };
  fitBudget(n);
  return n;
}

function totalChars(n: NormalizedIntentInputs): number {
  return (
    n.title.length +
    n.description.length +
    n.branch.length +
    n.commits.reduce((a, c) => a + c.length + 1, 0) +
    n.files.reduce((a, f) => a + f.path.length + 12, 0) +
    n.issues.reduce((a, i) => a + i.title.length + i.body.length, 0) +
    n.docs.reduce((a, d) => a + d.content.length, 0)
  );
}

/** Trim docs, then issue bodies, until the total input fits MAX_TOTAL_INPUT_CHARS. */
function fitBudget(n: NormalizedIntentInputs): void {
  const MIN_KEEP = 500;
  let excess = totalChars(n) - MAX_TOTAL_INPUT_CHARS;
  if (excess <= 0) return;
  for (const d of [...n.docs].sort((a, b) => b.content.length - a.content.length)) {
    if (excess <= 0) return;
    const cut = Math.min(excess, Math.max(0, d.content.length - MIN_KEEP));
    if (cut > 0) {
      d.content = d.content.slice(0, d.content.length - cut);
      d.truncated = true;
      excess -= cut;
    }
  }
  for (const i of [...n.issues].sort((a, b) => b.body.length - a.body.length)) {
    if (excess <= 0) return;
    const cut = Math.min(excess, Math.max(0, i.body.length - MIN_KEEP));
    if (cut > 0) {
      i.body = i.body.slice(0, i.body.length - cut);
      i.truncated = true;
      excess -= cut;
    }
  }
}

// ----------------------------------------------------------------------- hash

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as object).sort()) {
      out[k] = stable((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

/** Cache key: sha256 over prompt version + provider + model + canonical (sorted-key) inputs. */
export function inputHash(
  normalized: NormalizedIntentInputs,
  provider: string,
  model: string,
): string {
  const canonical = JSON.stringify(
    stable({ v: INTENT_PROMPT_VERSION, provider, model, inputs: normalized }),
  );
  return createHash('sha256').update(canonical).digest('hex');
}

// -------------------------------------------------------------------- sources

const SOURCE_TIER: Record<IntentSource['kind'], EvidenceTier> = {
  pr_title: 'direct',
  pr_description: 'direct',
  issue: 'direct',
  doc: 'linked_doc',
  branch: 'inferred',
  commits: 'inferred',
  files: 'inferred',
};

/** The changed-files block exactly as the prompt sends it (one `path +A -D` line per file). */
export function formatFileList(files: NormalizedIntentInputs['files']): string {
  return files.map((f) => `${f.path} +${f.additions} -${f.deletions}`).join('\n');
}

/** The sources the classifier may cite, with their (capped) tier. Empty sources are omitted. */
export function buildSources(n: NormalizedIntentInputs): IntentSource[] {
  const out: IntentSource[] = [];
  const push = (
    id: string,
    kind: IntentSource['kind'],
    ref: string,
    chars: number,
    truncated: boolean,
  ) => out.push({ id, kind, ref, tier: SOURCE_TIER[kind], chars, truncated });
  if (n.title) push('pr-title', 'pr_title', 'pr-title', n.title.length, false);
  if (n.description) {
    push('pr-description', 'pr_description', 'pr-description', n.description.length, n.descriptionTruncated);
  }
  for (const i of n.issues) push(`issue#${i.number}`, 'issue', `#${i.number}`, i.body.length + i.title.length, i.truncated);
  for (const d of n.docs) push(`doc:${d.path}`, 'doc', d.path, d.content.length, d.truncated);
  if (n.branch) push('branch', 'branch', 'branch', n.branch.length, false);
  if (n.commits.length) push('commits', 'commits', 'commits', n.commits.join('\n').length, false);
  if (n.files.length) push('files', 'files', 'files', formatFileList(n.files).length, false);
  return out;
}

// ------------------------------------------------------------------- finalize

export type FinalizedIntent = Pick<
  PrIntentRecord,
  | 'intent'
  | 'in_scope'
  | 'out_of_scope'
  | 'type'
  | 'acceptance'
  | 'evidence'
  | 'sources'
  | 'unresolved_refs'
  | 'confidence'
  | 'confidence_level'
>;

function clampList(items: string[]): string[] {
  return items
    .map((s) => cap(s.trim(), MAX_ITEM_CHARS))
    .filter((s) => s.length > 0)
    .slice(0, MAX_LIST_ITEMS);
}

function weakerTier(a: EvidenceTier, b: EvidenceTier): EvidenceTier {
  return TIER_RANK[a] <= TIER_RANK[b] ? a : b;
}

export function levelFor(confidence: number): ConfidenceLevel {
  if (confidence <= 0) return 'none';
  if (confidence >= LEVEL_HIGH) return 'high';
  if (confidence >= LEVEL_MEDIUM) return 'medium';
  return 'low';
}

/**
 * Pure policy: clamp model output, drop claims citing unknown sources, cap each
 * claim's tier by its source, and compute confidence and level. The model never
 * supplies confidence.
 */
export function finalizeIntent(
  derivation: IntentDerivation,
  normalized: NormalizedIntentInputs,
): FinalizedIntent {
  const sources = buildSources(normalized);
  const byId = new Map(sources.map((s) => [s.id, s]));

  const evidence: IntentEvidence[] = [];
  for (const e of derivation.evidence) {
    const src = byId.get(e.source_ref.trim());
    if (!src) continue; // unknown source → dropped
    const claim = cap(e.claim.trim(), MAX_ITEM_CHARS);
    if (!claim) continue;
    evidence.push({ claim, tier: weakerTier(e.tier, src.tier), source_ref: src.id });
    if (evidence.length >= MAX_EVIDENCE) break;
  }

  const weights = evidence
    .map((e) => TIER_WEIGHTS[e.tier])
    .sort((a, b) => b - a)
    .slice(0, 3);
  const base = weights.length ? weights.reduce((a, b) => a + b, 0) / weights.length : 0;

  const summary = cap(derivation.summary.trim(), MAX_SUMMARY_CHARS);
  const type: IntentType = derivation.type;
  const hasDescription = normalized.description.length > 0;
  const hasLinked = normalized.issues.length > 0 || normalized.docs.length > 0;
  let ceiling = 1;
  if (!hasDescription && !hasLinked) ceiling = Math.min(ceiling, CAP_NO_DESCRIPTION_NO_LINKED);
  else if (normalized.description.length < SHORT_DESCRIPTION_CHARS && !hasLinked) {
    ceiling = Math.min(ceiling, CAP_SHORT_DESCRIPTION_NO_LINKED);
  }
  if (summary.length === 0 || type === 'unknown') ceiling = Math.min(ceiling, CAP_WEAK_SUMMARY);

  const penalty = Math.min(UNRESOLVED_PENALTY_MAX, UNRESOLVED_PENALTY * normalized.unresolved.length);
  const raw = Math.min(base, ceiling) - penalty;
  const confidence = Math.round(Math.max(0, Math.min(1, raw)) * 100) / 100;

  return {
    intent: summary,
    in_scope: clampList(derivation.in_scope),
    out_of_scope: clampList(derivation.out_of_scope),
    type,
    acceptance: clampList(derivation.acceptance),
    evidence,
    sources,
    unresolved_refs: normalized.unresolved,
    confidence,
    confidence_level: levelFor(confidence),
  };
}

// ------------------------------------------------------------ review hand-off

/**
 * Map a stored record to the prompt input (plain mapper; null only without a record).
 * Whether an intent reaches the prompt (e.g. level 'none' is omitted) is decided
 * by reviewer-core's renderIntent, which owns prompt policy.
 */
export function toPromptIntent(
  record: Pick<
    PrIntentRecord,
    'intent' | 'type' | 'confidence_level' | 'in_scope' | 'out_of_scope' | 'acceptance'
  > | null | undefined,
): PromptIntent | null {
  if (!record) return null;
  return {
    summary: record.intent,
    type: record.type,
    confidence_level: record.confidence_level,
    in_scope: record.in_scope,
    out_of_scope: record.out_of_scope,
    acceptance: record.acceptance,
  };
}

/** Stale = the stored head differs from the PR's current head (both known). */
export function isStale(
  record: Pick<PrIntentRecord, 'head_sha'> | null | undefined,
  headSha: string | null | undefined,
): boolean {
  if (!record || !record.head_sha || !headSha) return false;
  return record.head_sha !== headSha;
}
