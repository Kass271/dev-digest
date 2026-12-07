import { SmartDiffRole, type SmartDiff } from '@devdigest/shared';
import {
  ASSET_EXTENSIONS,
  CONFIG_BASENAMES,
  CONFIG_BASENAME_PATTERNS,
  DOC_EXTENSIONS,
  GENERATED_SEGMENTS,
  I18N_SEGMENTS,
  LOCKFILE_BASENAMES,
  ROOT_SPLIT_NAME,
  SPLIT_THRESHOLD_LINES,
  TEST_SEGMENTS,
  WIRING_BASENAMES,
} from './constants.js';

/** Pure, deterministic smart-diff logic: no I/O, no LLM, no repo-intel. */

export interface ClassifiedFile {
  path: string;
  role: SmartDiffRole;
  additions: number;
  deletions: number;
}

export interface FindingLine {
  file: string;
  startLine: number;
}

function extname(base: string): string {
  const i = base.lastIndexOf('.');
  return i <= 0 ? '' : base.slice(i);
}

function isBoilerplate(segs: string[], base: string, ext: string): boolean {
  const dirs = segs.slice(0, -1);
  if (LOCKFILE_BASENAMES.has(base)) return true;
  if (dirs.includes('migrations') && (dirs.includes('meta') || base === '_journal.json')) return true;
  if (base.endsWith('.d.ts') || /\.generated\./.test(base) || /\.gen\./.test(base)) return true;
  if (dirs.some((d) => GENERATED_SEGMENTS.has(d))) return true;
  if (ext === '.json' && dirs.some((d) => I18N_SEGMENTS.has(d))) return true;
  if (DOC_EXTENSIONS.has(ext) || base.startsWith('license')) return true;
  // vendored code, except the API contracts under vendor/shared
  const v = dirs.indexOf('vendor');
  if (v !== -1 && dirs[v + 1] !== 'shared') return true;
  return ASSET_EXTENSIONS.has(ext);
}

function isTest(segs: string[], base: string): boolean {
  return (
    base.includes('.test.') ||
    base.includes('.spec.') ||
    segs.slice(0, -1).some((d) => TEST_SEGMENTS.has(d))
  );
}

function isConfig(segs: string[], base: string, ext: string): boolean {
  const dirs = segs.slice(0, -1);
  if (CONFIG_BASENAMES.has(base)) return true;
  if (CONFIG_BASENAME_PATTERNS.some((re) => re.test(base))) return true;
  if (dirs.includes('.github')) return true;
  if (ext === '.json' && dirs.includes('.claude')) return true;
  if (ext === '.sql' && dirs.includes('migrations')) return true;
  return false;
}

function isWiring(base: string, lowerPath: string): boolean {
  if (WIRING_BASENAMES.has(base)) return true;
  return lowerPath.includes('/lib/hooks/') || lowerPath.endsWith('/lib/api.ts');
}

/** Classify a repo-relative path. Precedence: boilerplate > tests > config > wiring > core. */
export function classifyFile(path: string): SmartDiffRole {
  const norm = path.replace(/^(\.\/)+/, '');
  const segs = norm.split('/').filter(Boolean);
  const base = (segs[segs.length - 1] ?? '').toLowerCase();
  const lowerSegs = segs.map((s) => s.toLowerCase());
  const lowerPath = lowerSegs.join('/');
  const ext = extname(base);
  if (isBoilerplate(lowerSegs, base, ext)) return 'boilerplate';
  if (isTest(lowerSegs, base)) return 'tests';
  if (isConfig(lowerSegs, base, ext)) return 'config';
  if (isWiring(base, lowerPath)) return 'wiring';
  return 'core';
}

/** Non-dismissed finding lines of the newest `kind === 'review'` entry (input newest-first). */
export function latestReviewFindings(
  reviews: {
    review: { kind: string };
    findings: { file: string; startLine: number; dismissedAt: Date | null }[];
  }[],
): FindingLine[] {
  const latest = reviews.find((r) => r.review.kind === 'review');
  if (!latest) return [];
  return latest.findings
    .filter((f) => f.dismissedAt === null)
    .map((f) => ({ file: f.file, startLine: f.startLine }));
}

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function topLevel(path: string): string {
  const norm = path.replace(/^(\.\/)+/, '');
  const i = norm.indexOf('/');
  return i === -1 ? ROOT_SPLIT_NAME : norm.slice(0, i);
}

function groupBy(files: ClassifiedFile[], key: (f: ClassifiedFile) => string) {
  const m = new Map<string, string[]>();
  for (const f of files) {
    const k = key(f);
    const list = m.get(k);
    if (list) list.push(f.path);
    else m.set(k, [f.path]);
  }
  return [...m.entries()]
    .sort(([a], [b]) => byString(a, b))
    .map(([name, paths]) => ({ name, files: paths.sort(byString) }));
}

export function splitSuggestion(classified: ClassifiedFile[]): SmartDiff['split_suggestion'] {
  const real = classified.filter((f) => f.role !== 'boilerplate');
  const total_lines = real.reduce((n, f) => n + f.additions + f.deletions, 0);
  const too_big = total_lines > SPLIT_THRESHOLD_LINES;
  if (!too_big) return { too_big, total_lines, proposed_splits: [] };
  let splits = groupBy(real, (f) => topLevel(f.path));
  if (splits.length < 2) splits = groupBy(real, (f) => f.role);
  return { too_big, total_lines, proposed_splits: splits.length < 2 ? [] : splits };
}

export function buildSmartDiff(
  files: { path: string; additions: number; deletions: number }[],
  findings: FindingLine[],
): SmartDiff {
  const lines = new Map<string, Set<number>>();
  for (const f of findings) {
    const s = lines.get(f.file) ?? new Set<number>();
    s.add(f.startLine);
    lines.set(f.file, s);
  }
  const classified: ClassifiedFile[] = files.map((f) => ({ ...f, role: classifyFile(f.path) }));
  const groups = SmartDiffRole.options
    .map((role) => ({
      role,
      files: classified
        .filter((f) => f.role === role)
        .sort((a, b) => byString(a.path, b.path))
        .map((f) => ({
          path: f.path,
          pseudocode_summary: null,
          additions: f.additions,
          deletions: f.deletions,
          finding_lines: [...(lines.get(f.path) ?? [])].sort((a, b) => a - b),
        })),
    }))
    .filter((g) => g.files.length > 0);
  return { groups, split_suggestion: splitSuggestion(classified) };
}
