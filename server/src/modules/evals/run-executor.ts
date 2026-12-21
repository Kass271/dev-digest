import { reviewPullRequest } from '@devdigest/reviewer-core';
import type { EvalReasonCode } from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import { classifyLlmFailure } from '../../platform/llm-failure.js';
import { aggregateRun, scoreCase, type CaseOutcome, type GroundedFinding } from './scoring.js';
import type {
  EvalCaseRecord,
  EvalCaseSnapshot,
  EvalRunPorts,
  EvalRunSnapshot,
} from './ports.js';

/** Thrown inside the executor when the provider cannot be resolved. */
class LlmUnavailableError extends Error {}

interface CaseRun {
  record: EvalCaseRecord;
  outcome: CaseOutcome;
}

/**
 * Runs the frozen cases of one eval run, one at a time. Failure is state: a case
 * error becomes an `error` result with a reason code; nothing is rethrown out of
 * the background job. Logs carry ids and numbers only (NFR-007).
 */
export class EvalRunExecutor {
  constructor(private ports: EvalRunPorts) {}

  async executeRun(runId: string, snapshot: EvalRunSnapshot): Promise<void> {
    const { store, logger, now } = this.ports;
    const startedAt = now();
    logger.info(
      {
        runId,
        agentId: snapshot.agentId,
        agentVersion: snapshot.config.agent_version,
        cases: snapshot.cases.length,
      },
      'run started',
    );

    try {
      const outcomes: CaseOutcome[] = [];
      const reasons: EvalReasonCode[] = [];
      for (const [i, c] of snapshot.cases.entries()) {
        const { record, outcome } = await this.runCase(snapshot, c);
        outcomes.push(outcome);
        if (record.error) reasons.push(record.error);
        await store.saveCaseResult(runId, record);
        await store.updateProgress(runId, i + 1);
        logger.info(
          {
            runId,
            caseId: c.id,
            status: record.status,
            reason: record.error,
            durationMs: record.durationMs,
            costUsd: record.costUsd,
          },
          'case finished',
        );
      }

      const agg = aggregateRun(outcomes);
      const allErrored = outcomes.length > 0 && agg.cases_errored === outcomes.length;
      const durationMs = Math.max(0, now() - startedAt);
      await store.finishRun(runId, {
        status: allErrored ? 'failed' : 'completed',
        casesPassed: agg.cases_passed,
        casesErrored: agg.cases_errored,
        trials: agg.trials,
        recall: agg.recall,
        precision: agg.precision,
        citationAccuracy: agg.citation_accuracy,
        invalidCitations: agg.invalid_citations,
        costUsd: agg.cost_usd,
        durationMs,
        error: allErrored ? (reasons[0] ?? 'llm_error') : null,
      });
      logger.info(
        {
          runId,
          status: allErrored ? 'failed' : 'completed',
          casesPassed: agg.cases_passed,
          casesErrored: agg.cases_errored,
          durationMs,
        },
        allErrored ? 'run failed' : 'run finished',
      );
    } catch {
      // Store failure: record the run as interrupted if we still can; never rethrow.
      logger.error({ runId }, 'run failed');
      try {
        await store.finishRun(runId, {
          status: 'failed',
          casesPassed: 0,
          casesErrored: 0,
          trials: 0,
          recall: null,
          precision: null,
          citationAccuracy: null,
          invalidCitations: null,
          costUsd: null,
          durationMs: Math.max(0, now() - startedAt),
          error: 'interrupted',
        });
      } catch {
        logger.error({ runId }, 'run finish failed');
      }
    }
  }

  private async runCase(snapshot: EvalRunSnapshot, c: EvalCaseSnapshot): Promise<CaseRun> {
    const { resolveLlm, now } = this.ports;
    const started = now();
    const base = {
      caseId: c.id,
      caseName: c.name,
      snapshot: c,
      mustFindTotal: c.expected_output.filter((e) => e.kind === 'must_find').length,
    };
    try {
      const llm = await resolveLlm(snapshot.config.provider).catch(() => {
        throw new LlmUnavailableError();
      });
      const outcome = await reviewPullRequest({
        systemPrompt: snapshot.config.system_prompt,
        model: snapshot.config.model,
        diff: parseUnifiedDiff(c.input_diff),
        llm,
        strategy: snapshot.config.strategy as 'auto' | 'single-pass' | 'map-reduce',
        ...(c.input_meta?.title ? { task: c.input_meta.title } : {}),
        ...(c.input_meta?.description ? { prDescription: c.input_meta.description } : {}),
        ...(snapshot.skills.length > 0
          ? {
              skills: snapshot.skills.map((s) => ({
                name: s.name,
                version: s.version,
                body: s.body,
              })),
            }
          : {}),
      });
      const grounded: GroundedFinding[] = outcome.review.findings.map((f) => ({
        file: f.file,
        start_line: f.start_line,
        end_line: f.end_line,
        severity: f.severity,
        category: f.category,
        title: f.title,
      }));
      const score = scoreCase(c.expected_output, grounded, outcome.dropped.length);
      const costUsd = outcome.costUsd ?? null;
      return {
        record: {
          ...base,
          status: score.status,
          findings: score.findings,
          matchedMustFind: score.matched_must_find,
          mustFindTotal: score.must_find_total,
          mustNotFlagHits: score.must_not_flag_hits,
          invalidCitations: score.invalid_citations,
          costUsd,
          durationMs: Math.max(0, now() - started),
          error: null,
        },
        outcome: {
          status: score.status,
          cost_usd: costUsd,
          matched_must_find: score.matched_must_find,
          must_find_total: score.must_find_total,
          true_positives: score.true_positives,
          false_positives: score.false_positives,
          grounded: score.grounded,
          invalid_citations: score.invalid_citations,
        },
      };
    } catch (err) {
      const reason: EvalReasonCode =
        err instanceof LlmUnavailableError ? 'llm_unavailable' : classifyLlmFailure(err);
      return {
        record: {
          ...base,
          status: 'error',
          findings: [],
          matchedMustFind: 0,
          mustNotFlagHits: 0,
          invalidCitations: 0,
          costUsd: null,
          durationMs: Math.max(0, now() - started),
          error: reason,
        },
        outcome: { status: 'error', cost_usd: null },
      };
    }
  }
}
