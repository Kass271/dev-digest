import {
  BRIEF_LIMITS,
  type BlastResponse,
  type BriefInputKind,
  type BriefSpecUse,
  type Intent,
  type IssueMeta,
  type SmartDiffRole,
} from '@devdigest/shared';
import { wrapUntrusted, type PromptSectionInfo } from '@devdigest/reviewer-core';
import { cutChars } from '../../platform/cut-chars.js';
import { renderPrompt } from '../../platform/prompts.js';
import { KIND_SUGGESTIONS, PROMPT_SECTIONS, SYSTEM_TEMPLATE } from './constants.js';
import {
  isBlastMissing,
  missingInputs,
  orderDiffFiles,
  type LineRange,
} from './helpers.js';
import { linkedIssueNumber } from '../../platform/linked-issue.js';

/**
 * The brief prompt. Instructions come from `prompts/brief.system.md`; every
 * PR-, issue- or repository-derived string goes into an untrusted block of the
 * user message. Each section is built to its token cap, and only text already
 * cut to a multiple of that cap is ever counted.
 */

export interface BriefDiffFile {
  path: string;
  additions: number;
  deletions: number;
  role: SmartDiffRole | null;
  ranges: readonly LineRange[];
  findingLines: readonly number[];
}

export interface BriefFacts {
  title: string;
  description: string | null;
  /** The fetched linked issue; null when none is referenced or it could not be fetched. */
  issue: IssueMeta | null;
  intent: Intent | null;
  /** null = the blast computation failed. */
  blast: BlastResponse | null;
  diff: {
    /** The PR record's totals. */
    filesTotal: number;
    additions: number;
    deletions: number;
    /** The stored files. */
    files: readonly BriefDiffFile[];
  };
  /** Attached documents that could be read, in brief document order. */
  specs: readonly { path: string; text: string }[];
}

export interface BriefPromptSection {
  name: string;
  source: PromptSectionInfo['source'];
  /** As it appears in the prompt. For sizing only — never log it. */
  text: string;
  wrapped: boolean;
  tokens: number;
}

export interface BriefPrompt {
  system: string;
  user: string;
  sections: BriefPromptSection[];
  /** Server count of system + user, never above `BRIEF_LIMITS.INPUT_MAX_TOKENS`. */
  inputTokens: number;
  specUses: BriefSpecUse[];
  filesListed: number;
  missing: BriefInputKind[];
  /** Number of the linked issue that is in the prompt. */
  linkedIssue: number | null;
}

/** The content-free view of the sections, for `logPrompt`. */
export function promptSectionInfo(sections: readonly BriefPromptSection[]): PromptSectionInfo[] {
  return sections.map(({ name, source, text, wrapped, tokens }) => ({
    name,
    source,
    chars: text.length,
    tokens,
    wrapped,
  }));
}

type Count = (text: string) => number;

/** Untrusted text is cut to `cap × this` characters before it is ever counted. */
const CHARS_PER_TOKEN_CUT = 8;
const TITLE_MAX_CHARS = 300;
const NAME_MAX_CHARS = 200;
const PROSE_ENTRY_MAX_CHARS = 1_200;
const LINES_PER_FILE_MAX = 20;
const TRUNCATED = '[truncated]';
const SECTION_JOIN = '\n\n';
/** How `wrapUntrusted` ends every block of the user message. */
const CLOSING_LINE = '</untrusted>';

const oneLine = (s: string, max: number) => cutChars(s, max).replace(/[\r\n]+/g, ' ');
const path = (s: string) => oneLine(s, BRIEF_LIMITS.PATH_MAX_CHARS);

/**
 * Largest `n` in [0, max] whose `cost` is within `cap`, assuming a longer text
 * never costs less; null when 0 does not fit. A cost within `slack` of the cap
 * ends the search. Guesses are proportional, so the texts counted stay close to
 * the size that is sent (counting is the slow part); every third one bisects.
 */
function largestFit(
  max: number,
  cap: number,
  cost: (n: number) => number,
  slack = 0,
): number | null {
  let high = max;
  let highCost = cost(max);
  if (highCost <= cap) return max;
  let low = -1;
  let lowCost = 0;
  for (let step = 1; high - low > 1; step++) {
    const from = Math.max(low, 0);
    // Aim inside the slack, not at the cap: a guess a few tokens over wastes a count.
    const share = (cap - slack / 2 - lowCost) / (highCost - lowCost);
    const guess = step % 3 === 0 ? (low + high) >> 1 : Math.floor(from + (high - from) * share);
    const n = Math.min(high - 1, Math.max(low + 1, guess));
    const c = cost(n);
    if (c <= cap) {
      low = n;
      lowCost = c;
      if (cap - c <= slack) break;
    } else {
      high = n;
      highCost = c;
    }
  }
  return low < 0 ? null : low;
}

/** `render(text)` within `cap` tokens, cut with `[truncated]` when needed; null when nothing fits. */
function fitText(
  text: string,
  cap: number,
  count: Count,
  render: (body: string) => string,
): { text: string; truncated: boolean } | null {
  const bounded = cutChars(text, cap * CHARS_PER_TOKEN_CUT);
  if (bounded.length === text.length) {
    const whole = render(text);
    if (count(whole) <= cap) return { text: whole, truncated: false };
  }
  const cutAt = (n: number) => render(`${cutChars(bounded, n)}\n${TRUNCATED}`);
  const n = largestFit(bounded.length, cap, (k) => count(cutAt(k)), cap / 50);
  return n === null ? null : { text: cutAt(n), truncated: true };
}

/** As many whole entries as fit within `cap`, followed by the number left out. */
function fitList(
  entries: readonly string[],
  cap: number,
  count: Count,
  render: (body: string) => string,
  more: (left: number) => string,
): { text: string; listed: number } {
  let candidates = 0;
  for (let chars = 0; candidates < entries.length; candidates++) {
    chars += entries[candidates]!.length + 1;
    if (chars > cap * CHARS_PER_TOKEN_CUT) break;
  }
  const build = (k: number) => {
    const left = entries.length - k;
    return render([...entries.slice(0, k), ...(left > 0 ? [more(left)] : [])].join('\n'));
  };
  const listed = largestFit(candidates, cap, (k) => count(build(k))) ?? 0;
  return { text: build(listed), listed };
}

// ---------- Sections ----------

function prSection(facts: BriefFacts, cap: number, count: Count): string {
  const head = `## Pull request\n${wrapUntrusted('pr-title', oneLine(facts.title, TITLE_MAX_CHARS))}`;
  const description = facts.description?.trim();
  if (!description) return head;
  const fitted = fitText(
    description,
    cap,
    count,
    (body) => `${head}\n${wrapUntrusted('pr-description', body)}`,
  );
  return fitted?.text ?? head;
}

function issueSection(issue: IssueMeta, count: Count): string {
  const heading = `## Linked issue #${issue.number} (${issue.state === 'closed' ? 'closed' : 'open'})`;
  const title = oneLine(issue.title, TITLE_MAX_CHARS);
  const render = (body: string) =>
    `${heading}\n${wrapUntrusted('linked-issue', body ? `${title}\n\n${body}` : title)}`;
  const body = issue.body?.trim() ?? '';
  return fitText(body, BRIEF_LIMITS.SECTION_TOKENS.issue, count, render)?.text ?? render('');
}

function intentSection(intent: Intent, count: Count): string | null {
  const entry = (label: string, value: string) => `${label}: ${oneLine(value, PROSE_ENTRY_MAX_CHARS)}`;
  const entries = [
    ...(intent.intent.trim() ? [entry('Intent', intent.intent)] : []),
    ...intent.in_scope.map((s) => entry('In scope', s)),
    ...intent.out_of_scope.map((s) => entry('Out of scope', s)),
  ];
  if (entries.length === 0) return null;
  const cap = BRIEF_LIMITS.SECTION_TOKENS.intent;
  const render = (body: string) => `## Stated intent\n${wrapUntrusted('intent', body)}`;
  const list = fitList(entries, cap, count, render, (n) => `+${n} more`);
  if (list.listed > 0) return list.text;
  // Not even the first entry fits whole: send it cut rather than nothing.
  return fitText(entries[0]!, cap, count, render)?.text ?? null;
}

function blastSection(blast: BlastResponse, count: Count): string {
  const entries = [
    `Summary: ${oneLine(blast.summary, PROSE_ENTRY_MAX_CHARS)}`,
    ...(blast.degraded ? [`Degraded index: ${blast.reason ?? 'unknown'} (callers may be incomplete)`] : []),
    ...blast.changed_symbols.map(
      (s) => `Changed symbol: ${oneLine(s.name, NAME_MAX_CHARS)} in ${path(s.file)}`,
    ),
    ...blast.downstream.flatMap((d) => d.callers.map((c) => `Caller: ${path(c.file)}:${c.line}`)),
    ...blast.impacted_endpoints.map((e) => `Impacted endpoint: ${oneLine(e, NAME_MAX_CHARS)}`),
  ];
  return fitList(
    entries,
    BRIEF_LIMITS.SECTION_TOKENS.blast,
    count,
    (body) => `## Blast radius\n${wrapUntrusted('blast-radius', body)}`,
    (n) => `+${n} more`,
  ).text;
}

function diffEntry(file: BriefDiffFile): string {
  const list = (items: string[]) =>
    items.length > LINES_PER_FILE_MAX
      ? `${items.slice(0, LINES_PER_FILE_MAX).join(', ')}, …`
      : items.join(', ');
  const parts = [path(file.path), file.role ?? 'unknown role', `+${file.additions} -${file.deletions}`];
  if (file.ranges.length > 0) {
    parts.push(`changed lines ${list(file.ranges.map((r) => `${r.start}-${r.end}`))}`);
  }
  if (file.findingLines.length > 0) parts.push(`finding lines ${list(file.findingLines.map(String))}`);
  return parts.join(' | ');
}

function diffSection(diff: BriefFacts['diff'], count: Count): { text: string; listed: number } {
  const roles = new Map(diff.files.flatMap((f) => (f.role ? [[f.path, f.role] as const] : [])));
  const entries = orderDiffFiles(diff.files, roles).map(diffEntry);
  const cap = BRIEF_LIMITS.SECTION_TOKENS.diff;
  const totals = `${diff.filesTotal} changed files, +${diff.additions} -${diff.deletions}`;
  const build = (shown: string) =>
    fitList(
      entries,
      cap,
      count,
      (body) => `## Diff statistics\n${totals}${shown}\n${wrapUntrusted('diff-stats', body)}`,
      (n) => `+${n} more files not listed`,
    );
  if (diff.filesTotal <= diff.files.length) return build('');
  // The note's own numbers depend on how many fit, so count with the widest first.
  const note = (n: number) => `\nshowing ${n} of ${diff.filesTotal} files`;
  const { listed } = build(note(diff.filesTotal));
  return build(note(listed));
}

function specsSection(
  specs: BriefFacts['specs'],
  count: Count,
): { text: string | null; uses: BriefSpecUse[] } {
  const cap = BRIEF_LIMITS.SECTION_TOKENS.specs;
  let text = '## Attached documents';
  let used = count(text);
  let full = false;
  const uses = specs.map((doc): BriefSpecUse => {
    const skipped: BriefSpecUse = { path: doc.path, status: 'skipped', tokens: 0 };
    if (full) return skipped;
    const header = `Path: ${path(doc.path)}`;
    const render = (body: string) => `${text}\n${wrapUntrusted('document', `${header}\n\n${body}`)}`;
    const whole = doc.text.length <= cap * CHARS_PER_TOKEN_CUT ? render(doc.text) : null;
    let next = whole !== null && count(whole) <= cap ? whole : null;
    const status = next === null ? 'truncated' : 'sent';
    if (next === null && cap - used >= BRIEF_LIMITS.SPEC_MIN_TOKENS) {
      next = fitText(doc.text, cap, count, render)?.text ?? null;
    }
    // A cut or skipped document ends the list: nothing after it is sent.
    full = status !== 'sent' || next === null;
    if (next === null) return skipped;
    const total = count(next);
    const tokens = Math.max(0, total - used);
    text = next;
    used = total;
    return { path: doc.path, status, tokens };
  });
  return { text: uses.some((u) => u.status !== 'skipped') ? text : null, uses };
}

function missingLine(missing: readonly BriefInputKind[]): string {
  return missing.length === 0
    ? 'No facts are missing.'
    : `Missing facts (not available for this pull request, do not guess them): ${missing.join(', ')}.`;
}

// ---------- Messages ----------

/** Each distinct text is counted once per build. */
function memoized(count: Count): Count {
  const seen = new Map<string, number>();
  return (text) => {
    let n = seen.get(text);
    if (n === undefined) seen.set(text, (n = count(text)));
    return n;
  };
}

export async function buildBriefMessages(facts: BriefFacts, count: Count): Promise<BriefPrompt> {
  const countTokens = memoized(count);
  const caps = BRIEF_LIMITS.SECTION_TOKENS;
  let prCap: number = caps.pr;
  let pr = prSection(facts, prCap, countTokens);
  let issue = facts.issue ? issueSection(facts.issue, countTokens) : null;
  const intent = facts.intent ? intentSection(facts.intent, countTokens) : null;
  const blast =
    facts.blast && !isBlastMissing(facts.blast) ? blastSection(facts.blast, countTokens) : null;
  const diff = diffSection(facts.diff, countTokens);
  const specs = specsSection(facts.specs, countTokens);

  const render = async () => {
    const missing = missingInputs({
      hasIntent: facts.intent !== null,
      blast: facts.blast,
      description: facts.description,
      linkedIssue: { number: linkedIssueNumber(facts.description), fetched: facts.issue !== null },
      specsSent: specs.uses.filter((u) => u.status !== 'skipped').length,
    });
    const system = await renderPrompt(SYSTEM_TEMPLATE, {
      kinds: KIND_SUGGESTIONS.join(', '),
      missing: missingLine(missing),
    });
    const sections: BriefPromptSection[] = [];
    const add = (
      name: string,
      source: PromptSectionInfo['source'],
      text: string | null,
      wrapped = true,
    ) => {
      if (text !== null) sections.push({ name, source, text, wrapped, tokens: countTokens(text) });
    };
    add(PROMPT_SECTIONS.system, 'builtin', system, false);
    add(PROMPT_SECTIONS.pr, 'pull_request', pr);
    add(PROMPT_SECTIONS.linkedIssue, 'github_issue', issue);
    add(PROMPT_SECTIONS.intent, 'pr_intent', intent);
    add(PROMPT_SECTIONS.blast, 'repo_intel', blast);
    add(PROMPT_SECTIONS.diffStats, 'git_diff', diff.text);
    add(PROMPT_SECTIONS.specs, 'repo_doc', specs.text);
    const blocks = sections.slice(1);
    const user = blocks.map((s) => s.text).join(SECTION_JOIN);
    // The system prompt plus the count of `user`, without counting it all again:
    // every block ends with a closing tag line and starts a new line with `##`,
    // where the tokenizer splits anyway.
    const joinCost = countTokens(`${CLOSING_LINE}${SECTION_JOIN}`) - countTokens(CLOSING_LINE);
    const inputTokens =
      sections.reduce((n, s) => n + s.tokens, 0) + joinCost * Math.max(0, blocks.length - 1);
    return { system, user, sections, missing, inputTokens };
  };

  let result = await render();
  const over = () => result.inputTokens - BRIEF_LIMITS.INPUT_MAX_TOKENS;
  // Final trim: specs, then the issue, then more of the description.
  if (over() > 0 && specs.text !== null) {
    specs.text = null;
    specs.uses = specs.uses.map((u) => ({ path: u.path, status: 'skipped', tokens: 0 }));
    result = await render();
  }
  if (over() > 0 && issue !== null) {
    issue = null;
    result = await render();
  }
  while (over() > 0 && prCap > 0) {
    prCap = Math.max(0, Math.min(prCap, countTokens(pr)) - over());
    pr = prSection(facts, prCap, countTokens);
    result = await render();
  }
  if (over() > 0) throw new Error('Brief input exceeds the token budget');

  return {
    ...result,
    specUses: specs.uses,
    filesListed: diff.listed,
    linkedIssue: issue !== null ? facts.issue!.number : null,
  };
}
