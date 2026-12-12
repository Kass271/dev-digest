import { LOG_LEVEL } from './config.js';

/**
 * JSON-lines logger that writes to STDERR only: stdout carries the MCP
 * protocol and a stray write there breaks the client (plan NFR-3, S-9).
 * Callers log tool name, duration, outcome code and HTTP status — never
 * response bodies or arbitrary arguments.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type Fields = Record<string, unknown>;

export interface Logger {
  debug(event: string, fields?: Fields): void;
  info(event: string, fields?: Fields): void;
  warn(event: string, fields?: Fields): void;
  error(event: string, fields?: Fields): void;
}

const RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE_KEY = /authorization|token|secret|password|api[-_]?key|^key$|cookie/i;
const MAX_DEPTH = 4;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[depth]';
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Fields = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function createLogger(
  write: (line: string) => void = (line) => {
    process.stderr.write(line);
  },
  level: LogLevel = LOG_LEVEL,
  now: () => Date = () => new Date(),
): Logger {
  const emit = (lvl: LogLevel, event: string, fields?: Fields): void => {
    if (RANK[lvl] < RANK[level]) return;
    const record = { ts: now().toISOString(), level: lvl, event, ...(fields ? (redact(fields) as Fields) : {}) };
    write(`${JSON.stringify(record)}\n`);
  };
  return {
    debug: (e, f) => emit('debug', e, f),
    info: (e, f) => emit('info', e, f),
    warn: (e, f) => emit('warn', e, f),
    error: (e, f) => emit('error', e, f),
  };
}

/** Logger that drops everything (tests). */
export const silentLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} };
