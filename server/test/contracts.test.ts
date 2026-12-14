import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  Risks,
  PrHistory,
  BRIEF_LIMITS,
  PrBrief,
  PrBriefResponse,
  SmartDiff,
  SmartDiffRole,
  SmartDiffResponse,
  Conformance,
  ONBOARDING_LIMITS,
  OnboardingTour,
  OnboardingTourResponse,
  EvalRun,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
  PrMeta,
  RunSummary,
  RunStats,
  IntentDerivation,
  PrIntentRecord,
  PrIntentResponse,
  IntentTraceSnapshot,
  PromptAssembly,
  FEATURE_MODELS,
} from '@devdigest/shared';

describe('run cost contract fields (server/Specs/run-cost.md)', () => {
  const stats = { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0' };
  it('RunStats accepts cost_usd and legacy traces without it', () => {
    expect(RunStats.parse({ ...stats, cost_usd: 0.0123 }).cost_usd).toBe(0.0123);
    expect(RunStats.parse({ ...stats, cost_usd: null }).cost_usd).toBeNull();
    expect(RunStats.parse(stats).cost_usd).toBeUndefined();
  });
  it('RunSummary requires cost_usd as number | null', () => {
    const base = {
      run_id: 'r', agent_id: null, agent_name: null, provider: null, model: null, status: 'done',
      error: null, duration_ms: 1, tokens_in: 1, tokens_out: 1, findings_count: 0, grounding: null,
      ran_at: null, score: null, blockers: null,
    };
    expect(RunSummary.parse({ ...base, cost_usd: 0.5 }).cost_usd).toBe(0.5);
    expect(RunSummary.parse({ ...base, cost_usd: null }).cost_usd).toBeNull();
    expect(RunSummary.safeParse(base).success).toBe(false);
  });
  it('PrMeta cost_usd is optional', () => {
    const pr = {
      number: 1, title: 't', author: 'a', branch: 'b', base: 'main', head_sha: 'x',
      additions: 0, deletions: 0, files_count: 0, status: 'needs_review',
    };
    expect(PrMeta.parse(pr).cost_usd).toBeUndefined();
    expect(PrMeta.parse({ ...pr, cost_usd: 0.014 }).cost_usd).toBe(0.014);
  });
});

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('SmartDiffRole has five roles in reading order', () => {
    expect(SmartDiffRole.options).toEqual(['core', 'wiring', 'tests', 'config', 'boilerplate']);
    expect(SmartDiffRole.safeParse('docs').success).toBe(false);
  });

  it('SmartDiff parses one group per role', () => {
    const d = SmartDiff.parse({
      groups: SmartDiffRole.options.map((role) => ({
        role,
        files: [{ path: `${role}.ts`, additions: 1, deletions: 0, finding_lines: [] }],
      })),
      split_suggestion: { too_big: false, total_lines: 5, proposed_splits: [] },
    });
    expect(d.groups.map((g) => g.role)).toEqual([...SmartDiffRole.options]);
  });

  it('SmartDiffResponse accepts pseudocode_summary null', () => {
    const r = SmartDiffResponse.parse({
      groups: [{ role: 'tests', files: [{ path: 'a.test.ts', pseudocode_summary: null, additions: 1, deletions: 1, finding_lines: [3] }] }],
      split_suggestion: { too_big: false, total_lines: 2, proposed_splits: [] },
    });
    expect(r.groups[0]!.files[0]!.pseudocode_summary).toBeNull();
  });

  it('Conformance / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      EvalRun.parse({
        recall: 0.82,
        precision: 0.91,
        citation_accuracy: 0.95,
        traces_passed: 17,
        traces_total: 20,
        duration_ms: 12000,
        cost_usd: 0.23,
        per_trace: [{ name: 't01', pass: true, expected: 'x', actual: 'x' }],
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });
});

describe('intent layer contracts (server/Specs/intent-layer.md)', () => {
  const record = {
    pr_id: 'p', intent: 's', in_scope: [], out_of_scope: [], type: 'feature', acceptance: [],
    evidence: [{ claim: 'c', tier: 'direct', source_ref: 'pr-title' }],
    sources: [{ id: 'pr-title', kind: 'pr_title', ref: 't', tier: 'direct', chars: 1, truncated: false }],
    unresolved_refs: [{ kind: 'external_url', ref: 'https://x.test/a' }],
    confidence: 0.5, confidence_level: 'medium', head_sha: null, provider: null, model: null,
    tokens_in: null, tokens_out: null, cost_usd: null, derived_at: '2026-12-04T00:00:00Z',
  };
  it('IntentDerivation has every field required', () => {
    const ok = { summary: 's', type: 'bugfix', in_scope: [], out_of_scope: [], acceptance: [], evidence: [] };
    expect(IntentDerivation.safeParse(ok).success).toBe(true);
    expect(IntentDerivation.safeParse({ ...ok, type: 'nope' }).success).toBe(false);
    const { evidence: _e, ...rest } = ok;
    expect(IntentDerivation.safeParse(rest).success).toBe(false);
  });
  it('PrIntentRecord / PrIntentResponse parse and bound confidence', () => {
    expect(PrIntentRecord.safeParse(record).success).toBe(true);
    expect(PrIntentRecord.safeParse({ ...record, confidence: 1.5 }).success).toBe(false);
    expect(PrIntentResponse.safeParse({ intent: null, stale: false, cached: false }).success).toBe(true);
  });
  it('trace and finding fields are nullish so old data still parses', () => {
    expect(PromptAssembly.safeParse({ system: 's', user: 'u' }).success).toBe(true);
    expect(IntentTraceSnapshot.safeParse({ status: 'failed', reason: 'no_key' }).success).toBe(true);
    const { evidence: _e, ...slim } = record;
    expect(IntentTraceSnapshot.safeParse({ status: 'derived', record: slim }).success).toBe(true);
    const f = { id: 'f', severity: 'WARNING', category: 'bug', title: 't', file: 'a.ts', start_line: 1, end_line: 1, rationale: 'r', confidence: 0.5 };
    expect(Finding.safeParse(f).success).toBe(true);
    expect(Finding.parse({ ...f, outside_intent: true }).outside_intent).toBe(true);
  });
  it('registry default for review_intent is the cheap OpenRouter model', () => {
    const d = FEATURE_MODELS.find((m) => m.id === 'review_intent');
    expect([d?.defaultProvider, d?.defaultModel]).toEqual(['openrouter', 'deepseek/deepseek-v4-flash']);
  });
});

describe('Onboarding Tour contract', () => {
  const L = ONBOARDING_LIMITS;
  // A 3-byte BMP character: one code unit for Zod, three bytes on the wire.
  const text = (length: number) => '\u4e2d'.repeat(length);
  const list = <T>(length: number, item: T) => Array.from({ length }, () => item);

  const maxTour = (): OnboardingTour => ({
    repo_id: '00000000-0000-0000-0000-000000000000',
    generated_at: '2026-12-13T12:00:00.000Z',
    files_indexed: 1_000_000,
    provider: 'openrouter',
    model: 'anthropic/claude-sonnet',
    indexed_sha: 'a'.repeat(40),
    architecture_overview: {
      body: text(L.ARCH_BODY_MAX_CHARS),
      diagram: text(L.DIAGRAM_MAX_CHARS),
    },
    critical_paths: {
      files: list(L.CRITICAL_FILES_MAX, {
        path: text(L.PATH_MAX_CHARS),
        note: text(L.FILE_NOTE_MAX_CHARS),
      }),
    },
    how_to_run: { steps: list(L.MAX_RUN_STEPS, text(L.RUN_STEP_MAX_CHARS)) },
    guided_reading: {
      files: list(L.READING_PATH_SIZE, {
        path: text(L.PATH_MAX_CHARS),
        why: text(L.FILE_NOTE_MAX_CHARS),
        rank_percentile: 100,
      }),
    },
    first_tasks: {
      tasks: list(L.MAX_FIRST_TASKS, {
        title: text(L.TASK_TITLE_MAX_CHARS),
        scope: text(L.PATH_MAX_CHARS),
        complexity: 'medium' as const,
      }),
    },
  });

  it('accepts a tour with every list full and every text at its limit', () => {
    expect(OnboardingTour.safeParse(maxTour()).success).toBe(true);
  });

  it.each<[string, (tour: OnboardingTour) => void]>([
    ['architecture body', (t) => (t.architecture_overview.body += 'x')],
    ['diagram', (t) => (t.architecture_overview.diagram += 'x')],
    ['critical files count', (t) => t.critical_paths.files.push({ path: 'a', note: null })],
    ['run step length', (t) => (t.how_to_run.steps[0] += 'x')],
    ['run step count', (t) => t.how_to_run.steps.push('x')],
    ['reading why', (t) => (t.guided_reading.files[0] = { path: 'a', why: text(L.FILE_NOTE_MAX_CHARS + 1), rank_percentile: 1 })],
    ['rank percentile', (t) => (t.guided_reading.files[0] = { path: 'a', why: null, rank_percentile: 101 })],
    ['task scope', (t) => (t.first_tasks.tasks[0] = { title: 'a', scope: text(L.PATH_MAX_CHARS + 1), complexity: 'low' })],
  ])('rejects an over-limit %s', (_name, breakIt) => {
    const tour = maxTour();
    breakIt(tour);
    expect(OnboardingTour.safeParse(tour).success).toBe(false);
  });

  it('rejects the legacy generic shape', () => {
    const legacy = { sections: [{ kind: 'overview', title: 'x', body: 'y', links: [] }] };
    expect(OnboardingTour.safeParse(legacy).success).toBe(false);
  });

  it('keeps the largest response within 64 KB', () => {
    const response = OnboardingTourResponse.parse({
      tour: maxTour(),
      generating: false,
      index_changed: false,
    });
    expect(Buffer.byteLength(JSON.stringify(response))).toBeLessThanOrEqual(65_536);
  });
});

describe('PR Why + Risk Brief contract', () => {
  const L = BRIEF_LIMITS;
  const text = (length: number) => 'x'.repeat(length);
  const list = <T>(length: number, item: T) => Array.from({ length }, () => item);
  const risk = {
    kind: 'security',
    title: text(L.RISK_TITLE_MAX_CHARS),
    explanation: text(L.RISK_EXPLANATION_MAX_CHARS),
    severity: 'high' as const,
    file_refs: list(L.FILE_REFS_MAX, 'a.ts'),
  };

  const maxBrief = (): PrBrief => ({
    intent: { intent: 'x', in_scope: ['a'], out_of_scope: ['b'] },
    blast: { changed_symbols: [], downstream: [], summary: 's' },
    risks: { risks: list(L.RISKS_MAX, risk) },
    history: { history: [] },
    summary: text(L.SUMMARY_MAX_CHARS),
    review_focus: list(L.FOCUS_MAX, {
      file: text(L.PATH_MAX_CHARS),
      line: 1,
      reason: text(L.FOCUS_REASON_MAX_CHARS),
    }),
    head_sha: 'a'.repeat(40),
    generated_at: '2026-12-14T12:00:00.000Z',
    provider: 'openrouter',
    model: 'm',
    tokens_in: L.INPUT_MAX_TOKENS,
    tokens_out: L.OUTPUT_MAX_TOKENS,
    cost_usd: 0.01,
    missing_inputs: ['intent', 'blast', 'description', 'linked_issue', 'specs'],
    inputs: {
      input_tokens: L.INPUT_MAX_TOKENS,
      files_total: 120,
      files_stored: 100,
      files_listed: 40,
      linked_issue: 7,
      specs: [{ path: 'docs/a.md', status: 'truncated', tokens: L.SPEC_MIN_TOKENS }],
      dropped: { risks: 0, review_focus: 0, file_refs: 0 },
    },
  });

  it('accepts a response with no intent, no blast and empty history; rejects it without summary', () => {
    const brief = { ...maxBrief(), intent: null, blast: null, history: { history: [] } };
    const response = { brief, stale: false, generating: false };
    expect(PrBriefResponse.safeParse(response).success).toBe(true);
    const { summary: _summary, ...rest } = brief;
    expect(PrBriefResponse.safeParse({ ...response, brief: rest }).success).toBe(false);
  });

  it('accepts a brief with every list full and every text at its limit', () => {
    expect(PrBrief.safeParse(maxBrief()).success).toBe(true);
  });

  it.each<[string, (brief: PrBrief) => void]>([
    ['risk count', (b) => b.risks.risks.push(risk)],
    ['file ref count', (b) => (b.risks.risks[0] = { ...risk, file_refs: list(L.FILE_REFS_MAX + 1, 'a.ts') })],
    ['empty file refs', (b) => (b.risks.risks[0] = { ...risk, file_refs: [] })],
    ['summary length', (b) => (b.summary += 'x')],
    ['focus count', (b) => b.review_focus.push({ file: 'a', line: 1, reason: 'r' })],
    ['focus reason length', (b) => (b.review_focus[0] = { file: 'a', line: 1, reason: text(L.FOCUS_REASON_MAX_CHARS + 1) })],
    ['focus line', (b) => (b.review_focus[0] = { file: 'a', line: 0, reason: 'r' })],
  ])('rejects an invalid %s', (_name, breakIt) => {
    const brief = maxBrief();
    breakIt(brief);
    expect(PrBrief.safeParse(brief).success).toBe(false);
  });

  it('section caps sum to the input budget', () => {
    const sum = Object.values(L.SECTION_TOKENS).reduce((a, b) => a + b, 0);
    expect(sum).toBe(L.INPUT_MAX_TOKENS);
  });
});
