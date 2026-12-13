import { ONBOARDING_LIMITS, type OnboardingComplexity } from '@devdigest/shared';
import type { OnboardingNarrative } from './constants.js';

/**
 * Pure rules of the onboarding tour: which files are listed and in what order,
 * how much repository text goes into the prompt, and what of the model's answer
 * is kept. Every regex here is linear and runs on input already cut to a limit.
 */

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
/** C0 controls except `\n` and `\t`. */
const STRIPPED_CONTROLS = /[\u0000-\u0008\u000b-\u001f]/g;
const LINE_BREAK = /[\r\n\u000b\u000c\u0085\u2028\u2029]/;
/** Other control characters: refused in a step, which the user copies into a shell. */
const STEP_CONTROLS = /[\u0000-\u0008\u000e-\u001f\u007f]/;

/** `slice(0, max)` that never leaves half of a surrogate pair (jsonb rejects one). */
function cut(s: string, max: number): string {
  const out = s.slice(0, max);
  const last = out.charCodeAt(out.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? out.slice(0, -1) : out;
}

export function isSafePath(p: string): boolean {
  return p.length > 0 && p.length <= ONBOARDING_LIMITS.PATH_MAX_CHARS && !CONTROL_CHARS.test(p);
}

// ---------- File selection ----------

export interface ReadingPathFile {
  path: string;
  rank_percentile: number;
}

/** The highest-ranked safe paths, ties by path in code-point order. */
export function orderReadingPath(
  paths: readonly string[],
  ranks: readonly { path: string; percentile: number }[],
): ReadingPathFile[] {
  const percentileOf = new Map(ranks.map((r) => [r.path, r.percentile]));
  return [...new Set(paths)]
    .filter(isSafePath)
    .map((path) => ({ path, rank_percentile: percentileOf.get(path) ?? 0 }))
    .sort(
      (a, b) =>
        b.rank_percentile - a.rank_percentile || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
    )
    .slice(0, ONBOARDING_LIMITS.READING_PATH_SIZE);
}

/** Dependency chains in chain order, first occurrence kept, capped. */
export function flattenCriticalFiles(chains: readonly (readonly string[])[]): string[] {
  return [...new Set(chains.flat().filter(isSafePath))].slice(
    0,
    ONBOARDING_LIMITS.CRITICAL_FILES_MAX,
  );
}

// ---------- Model notes ----------

export interface FileNote {
  path: string;
  note: string | null;
}

/**
 * One entry per sent path, in the sent order, with the first note the model gave
 * for it. `dropped` counts notes for unsent or already-noted paths.
 */
export function attachNotes(
  sentPaths: readonly string[],
  pairs: readonly { path: string; note: string }[],
  max: number = ONBOARDING_LIMITS.FILE_NOTE_MAX_CHARS,
): { items: FileNote[]; dropped: number } {
  const sent = new Set(sentPaths);
  const notes = new Map<string, string>();
  let dropped = 0;
  for (const { path, note } of pairs) {
    if (sent.has(path) && !notes.has(path)) notes.set(path, note);
    else dropped += 1;
  }
  return {
    items: sentPaths.map((path) => ({ path, note: clampProse(notes.get(path) ?? '', max) || null })),
    dropped,
  };
}

// ---------- Prompt inputs ----------

export interface ManifestText {
  name: string;
  text: string;
}

export interface RawInputs {
  readme: string | null;
  manifests: readonly ManifestText[];
  repoMap: string;
  rankedPaths: readonly string[];
  readingPath: readonly string[];
  criticalFiles: readonly string[];
}

/** The untrusted prompt parts, each already cut. An empty part is absent. */
export interface BoundedInputs {
  readme: string | null;
  manifests: ManifestText[];
  repoMap: string;
  /** Newline-joined path lists. */
  rankedPaths: string;
  readingPath: string;
  criticalFiles: string;
  totalChars: number;
}

export function boundInputs(raw: RawInputs): BoundedInputs {
  const limits = ONBOARDING_LIMITS;
  const readme = raw.readme === null ? null : cut(raw.readme, limits.README_MAX_CHARS) || null;
  const manifests = limits.MANIFEST_ALLOWLIST.flatMap((name) => {
    const found = raw.manifests.find((m) => m.name === name);
    return found ? [{ name: found.name, text: cut(found.text, limits.MANIFEST_MAX_CHARS) }] : [];
  }).slice(0, limits.MAX_MANIFESTS);
  const repoMap = cut(raw.repoMap, limits.REPO_MAP_MAX_CHARS);
  const readingPath = raw.readingPath.filter(isSafePath).join('\n');
  const criticalFiles = raw.criticalFiles.filter(isSafePath).join('\n');

  const fixedChars =
    (readme?.length ?? 0) +
    manifests.reduce((n, m) => n + m.text.length, 0) +
    repoMap.length +
    readingPath.length +
    criticalFiles.length;

  let rankedPaths = '';
  for (const path of raw.rankedPaths.filter(isSafePath).slice(0, limits.RANKED_PATHS_CONTEXT)) {
    const next = rankedPaths ? `${rankedPaths}\n${path}` : path;
    if (fixedChars + next.length > limits.UNTRUSTED_MAX_CHARS) break;
    rankedPaths = next;
  }

  return {
    readme,
    manifests,
    repoMap,
    rankedPaths,
    readingPath,
    criticalFiles,
    totalChars: fixedChars + rankedPaths.length,
  };
}

// ---------- How-to-run grounding ----------

const SCRIPTS_KEY = '"scripts"';
const OBJECT_OPENING = /^\s*:\s*\{/;
const SCRIPT_NAME = /"([^"\\\n]{1,100})"\s*:/g;
const MAKE_TARGET = /^([A-Za-z0-9_.-]{1,100}):(?!=)/;
const COMMENT_START = /\s#/;
/**
 * The only characters a trailing comment may hold. The comment is copied with the
 * command, and not every shell treats `#` as a comment (interactive zsh does not).
 */
const SAFE_COMMENT = /^#[A-Za-z0-9 .,:/_+=@%#-]*$/;

/** Keys of the `scripts` object, read only from the excerpt actually sent. */
export function extractDeclaredScripts(pkgExcerpt: string): string[] {
  let from = pkgExcerpt.indexOf(SCRIPTS_KEY);
  while (from !== -1) {
    const start = from + SCRIPTS_KEY.length;
    const opening = OBJECT_OPENING.exec(pkgExcerpt.slice(start));
    if (opening) {
      const open = start + opening[0].length;
      const close = pkgExcerpt.indexOf('}', open);
      const block = pkgExcerpt.slice(open, close === -1 ? undefined : close);
      return [...block.matchAll(SCRIPT_NAME)].map((m) => m[1]!);
    }
    from = pkgExcerpt.indexOf(SCRIPTS_KEY, start);
  }
  return [];
}

export function extractMakeTargets(makefileExcerpt: string): string[] {
  return makefileExcerpt.split('\n').flatMap((line) => {
    const target = MAKE_TARGET.exec(line)?.[1];
    return target ? [target] : [];
  });
}

export interface GroundingSources {
  /** README and manifest excerpts as sent to the model. */
  sentTexts: readonly string[];
  scripts: readonly string[];
  targets: readonly string[];
}

function isDeclaredInvocation(command: string, { scripts, targets }: GroundingSources): boolean {
  const [tool, second, third, ...rest] = command.split(/\s+/);
  if (second === undefined || rest.length > 0) return false;
  if (third === undefined) {
    if (tool === 'make') return targets.includes(second);
    return (tool === 'pnpm' || tool === 'yarn') && scripts.includes(second);
  }
  return (
    (tool === 'npm' || tool === 'pnpm' || tool === 'bun') &&
    second === 'run' &&
    scripts.includes(third)
  );
}

/** Whether every quote opened in the command is closed (shell quoting rules). */
function hasBalancedQuotes(command: string): boolean {
  let quote: string | null = null;
  for (let i = 0; i < command.length; i += 1) {
    const char = command[i]!;
    if (char === '\\' && quote !== "'") i += 1;
    else if (char === quote) quote = null;
    else if (quote === null && (char === '"' || char === "'")) quote = char;
  }
  return quote === null;
}

function isGrounded(step: string, sources: GroundingSources): boolean {
  if (step.length > ONBOARDING_LIMITS.RUN_STEP_MAX_CHARS) return false;
  if (LINE_BREAK.test(step) || STEP_CONTROLS.test(step)) return false;
  const comment = step.search(COMMENT_START);
  const command = (comment === -1 ? step : step.slice(0, comment)).trim();
  if (comment !== -1 && !SAFE_COMMENT.test(step.slice(comment).trim())) return false;
  // Either one would let the text that follows the command become part of it.
  if (!command || command.endsWith('\\') || !hasBalancedQuotes(command)) return false;
  return (
    sources.sentTexts.some((text) => text.includes(command)) ||
    isDeclaredInvocation(command, sources)
  );
}

/** Grounded steps, unchanged and in model order; a step is never shortened. */
export function groundSteps(
  steps: readonly string[],
  sources: GroundingSources,
): { steps: string[]; dropped: number } {
  const kept = steps
    .filter((step) => isGrounded(step, sources))
    .slice(0, ONBOARDING_LIMITS.MAX_RUN_STEPS);
  return { steps: kept, dropped: steps.length - kept.length };
}

// ---------- Model prose and tasks ----------

export function clampProse(s: string, max: number): string {
  return cut(s.replace(STRIPPED_CONTROLS, '').trim(), max);
}

/** A diagram is kept whole or not at all. */
export function clampDiagram(d: string | null): string | null {
  const text = d?.replace(STRIPPED_CONTROLS, '').trim();
  return text && text.length <= ONBOARDING_LIMITS.DIAGRAM_MAX_CHARS ? text : null;
}

/**
 * The scope unchanged when it may be looked up in the clone, else `null`.
 * Whether it exists is the service's check.
 */
export function scopeCandidate(scope: string | null): string | null {
  if (scope === null || !isSafePath(scope)) return null;
  if (scope.startsWith('/') || scope.split('/').includes('..')) return null;
  return scope;
}

export interface TaskCandidate {
  title: string;
  scope: string | null;
  complexity: OnboardingComplexity;
}

export function selectTasks(tasks: OnboardingNarrative['first_tasks']): TaskCandidate[] {
  return tasks.slice(0, ONBOARDING_LIMITS.MAX_FIRST_TASKS).map((task) => ({
    title: clampProse(task.title, ONBOARDING_LIMITS.TASK_TITLE_MAX_CHARS),
    scope: scopeCandidate(task.scope),
    complexity: task.complexity,
  }));
}
