export { EVAL_LIMITS } from '@devdigest/shared';

/** Stable error codes of the eval case API (spec §9.2). Messages never carry driver text. */
export const EVAL_ERROR = {
  nameRequired: 'name_required',
  nameTooLong: 'name_too_long',
  duplicateCaseName: 'duplicate_case_name',
  diffTooLarge: 'diff_too_large',
  invalidDiff: 'invalid_diff',
  tooManyExpectations: 'too_many_expectations',
  prMetaTooLong: 'pr_meta_too_long',
  invalidLineRange: 'invalid_line_range',
  expectationFileNotInDiff: 'expectation_file_not_in_diff',
  expectationOutsideDiff: 'expectation_outside_diff',
  tooManyCases: 'too_many_cases',
  unsupportedOwnerKind: 'unsupported_owner_kind',
  findingNotTriaged: 'finding_not_triaged',
  agentMissing: 'agent_missing',
} as const;
export type EvalErrorCode = (typeof EVAL_ERROR)[keyof typeof EVAL_ERROR];

/** Postgres unique-violation SQLSTATE (eval_cases_agent_name_uq). */
export const PG_UNIQUE_VIOLATION = '23505';

/** Name used when a finding title slugifies to nothing. */
export const FALLBACK_CASE_NAME = 'finding';
