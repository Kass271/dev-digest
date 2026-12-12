import { describe, it, expect } from 'vitest';
import { BlastResponse } from '@devdigest/shared';
import { buildBlastResponse, buildSummary, groupDownstream } from '../src/modules/blast/helpers.js';
import type { BlastResult } from '../src/modules/repo-intel/types.js';

const persistent: BlastResult = {
  changedSymbols: [
    { file: 'src/limiter.ts', name: 'take', kind: 'function' },
    { file: 'src/limiter.ts', name: 'Limiter', kind: 'class' },
    { file: 'src/other.ts', name: 'take', kind: 'function' }, // same name, other file
  ],
  callers: [
    { file: 'src/routes/pay.ts', symbol: 'handlePay', viaSymbol: 'take', line: 12, rank: 0.9 },
    { file: 'src/jobs/sweep.ts', symbol: 'sweep', viaSymbol: 'take', line: 40, rank: 0.4 },
    { file: 'src/routes/pay.ts', symbol: 'handleRefund', viaSymbol: 'take', line: 30, rank: 0.9 },
    { file: 'src/x.ts', symbol: 'ghost', viaSymbol: 'notChanged', line: 1, rank: 0 },
  ],
  impactedEndpoints: ['POST /pay'],
  factsByFile: {
    'src/routes/pay.ts': { endpoints: ['POST /pay', 'POST /refund'], crons: [] },
    'src/jobs/sweep.ts': { endpoints: [], crons: ['0 * * * *'] },
  },
  degraded: false,
};

describe('groupDownstream', () => {
  it('one entry per distinct changed symbol name, callers grouped under it', () => {
    const d = groupDownstream(persistent);
    expect(d.map((x) => x.symbol)).toEqual(['take', 'Limiter']);
    expect(d[0]!.callers).toEqual([
      { name: 'handlePay', file: 'src/routes/pay.ts', line: 12 },
      { name: 'sweep', file: 'src/jobs/sweep.ts', line: 40 },
      { name: 'handleRefund', file: 'src/routes/pay.ts', line: 30 },
    ]);
    expect(d[0]!.endpoints_affected).toEqual(['POST /pay', 'POST /refund']);
    expect(d[0]!.crons_affected).toEqual(['0 * * * *']);
    expect(d[1]).toEqual({ symbol: 'Limiter', callers: [], endpoints_affected: [], crons_affected: [] });
  });

  it('drops callers of symbols that are not changed', () => {
    const all = groupDownstream(persistent).flatMap((d) => d.callers.map((c) => c.name));
    expect(all).not.toContain('ghost');
  });
});

describe('buildSummary', () => {
  const base = { symbols: 2, callers: 3, callerFiles: 2, endpoints: 0, crons: 0, degraded: false };
  it('counts, pluralised', () => {
    expect(buildSummary(base)).toBe('2 changed symbols, 3 callers in 2 files.');
    expect(buildSummary({ ...base, symbols: 1, callers: 1, callerFiles: 1, endpoints: 1, crons: 2 })).toBe(
      '1 changed symbol, 1 caller in 1 file, 1 endpoint, 2 cron jobs.',
    );
  });
  it('no callers / no symbols / degraded', () => {
    expect(buildSummary({ ...base, callers: 0, callerFiles: 0 })).toBe(
      '2 changed symbols, no callers outside their own files.',
    );
    expect(buildSummary({ ...base, symbols: 0 })).toBe('No changed symbols found.');
    expect(buildSummary({ ...base, degraded: true })).toBe(
      '2 changed symbols, 3 callers in 2 files. Index incomplete: callers may be missing.',
    );
  });
});

describe('buildBlastResponse', () => {
  it('matches the BlastResponse contract and summarises from counts', () => {
    const r = buildBlastResponse(persistent);
    expect(BlastResponse.parse(r)).toEqual(r);
    expect(r.changed_symbols).toHaveLength(3);
    expect(r.impacted_endpoints).toEqual(['POST /pay', 'POST /refund']);
    expect(r.degraded).toBe(false);
    expect(r.reason).toBeNull();
    expect(r.summary).toBe('2 changed symbols, 3 callers in 2 files, 2 endpoints, 1 cron job.');
  });

  it('counts a caller that reaches two changed symbols once', () => {
    const r = buildBlastResponse({
      changedSymbols: [
        { file: 'a.ts', name: 'f', kind: 'function' },
        { file: 'a.ts', name: 'g', kind: 'function' },
      ],
      callers: [
        { file: 'b.ts', symbol: 'h', viaSymbol: 'f', line: 3, rank: 0 },
        { file: 'b.ts', symbol: 'h', viaSymbol: 'g', line: 4, rank: 0 },
      ],
      impactedEndpoints: [],
      degraded: false,
    });
    expect(r.downstream.map((d) => d.callers.length)).toEqual([1, 1]);
    expect(r.summary).toBe('2 changed symbols, 1 caller in 1 file.');
  });

  it('degraded path: keeps the flat endpoint union and the reason', () => {
    const r = buildBlastResponse({
      changedSymbols: [{ file: 'a.ts', name: 'f', kind: 'function' }],
      callers: [{ file: 'b.ts', symbol: 'g', viaSymbol: 'f', line: 3, rank: 0 }],
      impactedEndpoints: ['GET /a'],
      degraded: true,
      reason: 'no_data',
    });
    expect(r.downstream[0]!.endpoints_affected).toEqual([]);
    expect(r.impacted_endpoints).toEqual(['GET /a']);
    expect(r).toMatchObject({ degraded: true, reason: 'no_data' });
    expect(r.summary).toContain('Index incomplete');
  });

  it('empty facade result', () => {
    const r = buildBlastResponse({ changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true });
    expect(r).toMatchObject({ downstream: [], reason: 'no_data', summary: 'No changed symbols found. Index incomplete: callers may be missing.' });
  });
});
