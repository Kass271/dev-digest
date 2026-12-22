export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) throw new Error('invalid duration');
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

export function isOlderThan(timestampMs: number, maxAgeMs: number): boolean {
  return Date.now() - timestampMs > maxAgeMs;
}
