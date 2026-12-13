import type { DocumentSourceLabel } from '@devdigest/shared';

/** Directory names (lowercase) that label a document's source. */
export const SOURCE_LABELS: readonly DocumentSourceLabel[] = ['specs', 'docs', 'insights'];

/** Files read at once, so a large listing cannot run out of file descriptors. */
export const READ_CONCURRENCY = 32;
