import { createHash } from 'node:crypto';

/** Stable JSON: object keys sorted recursively, `undefined` dropped. */
function canonical(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const parts = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`);
  return `{${parts.join(',')}}`;
}

/** `ds-` + first 8 hex chars of sha256 over the sorted canonical cases (order-independent). */
export function datasetVersion(snapshotCases: readonly unknown[]): string {
  const body = `[${snapshotCases.map(canonical).sort().join(',')}]`;
  return `ds-${createHash('sha256').update(body).digest('hex').slice(0, 8)}`;
}
