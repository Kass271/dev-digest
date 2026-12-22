import type {
  EvalCaseRecord,
  EvalRunFinish,
  EvalRunStore,
  NewEvalRun,
} from '../../src/modules/evals/ports.js';

/** In-memory EvalRunStore for executor unit tests. */
export class InMemoryEvalStore implements EvalRunStore {
  runs = new Map<string, NewEvalRun & { casesDone: number; finish?: EvalRunFinish }>();
  results: Array<EvalCaseRecord & { runId: string }> = [];
  private seq = 0;

  async createRun(run: NewEvalRun) {
    const id = `run-${++this.seq}`;
    this.runs.set(id, { ...run, casesDone: 0 });
    return { id, startedAt: new Date(0) };
  }
  async updateProgress(runId: string, casesDone: number) {
    this.runs.get(runId)!.casesDone = casesDone;
  }
  async saveCaseResult(runId: string, result: EvalCaseRecord) {
    this.results.push({ ...result, runId });
  }
  async finishRun(runId: string, finish: EvalRunFinish) {
    this.runs.get(runId)!.finish = finish;
  }
}
