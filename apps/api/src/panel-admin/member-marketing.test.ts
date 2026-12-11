import { describe, expect, it } from 'vitest';
import { fillMarketing, ledgerMarketing, panelMarketing, type MarketingView } from './member-marketing.js';

describe('Members screen marketing opt-in', () => {
  it("reads MFR's full shape, T2O's shape without `asked` and a plain true", () => {
    expect(
      panelMarketing({ granted: true, at: '2026-12-10T00:00:00.000Z', source: 'signup', asked: true }),
    ).toEqual({
      granted: true,
      at: '2026-12-10T00:00:00.000Z',
      source: 'signup',
      asked: true,
    });
    expect(panelMarketing({ granted: true, at: null, source: 'profile' })).toMatchObject({
      granted: true,
      asked: true,
    });
    expect(panelMarketing({ granted: false, at: null, source: 'signup' })).toMatchObject({
      granted: false,
      asked: true,
    });
    expect(panelMarketing(true)).toMatchObject({ granted: true, asked: true });
  });

  it('keeps "never asked" and gives nothing for null or a bare false', () => {
    expect(panelMarketing({ granted: false, at: null, source: null, asked: false })).toMatchObject({
      asked: false,
    });
    expect(panelMarketing(null)).toBeNull();
    expect(panelMarketing(false)).toBeNull();
    expect(panelMarketing({})).toBeNull();
  });

  it('maps ledger statuses to the labels Opted in / Declined / Withdrawn', () => {
    expect(ledgerMarketing('granted', null)).toMatchObject({ granted: true, asked: true });
    expect(ledgerMarketing('denied', null)).toMatchObject({ granted: false, source: 'signup' });
    expect(ledgerMarketing('withdrawn', null)).toMatchObject({ granted: false, source: 'madp_ledger' });
    expect(ledgerMarketing('unknown', null)).toBeNull();
  });

  it('asks the ledger only for rows the panel said nothing about (MHO sends null)', async () => {
    const asked: string[][] = [];
    const ledger = async (ids: string[]) => {
      asked.push(ids);
      return new Map<string, MarketingView>([['b', ledgerMarketing('granted', null)!]]);
    };
    const rows: { id: string; marketingOptIn?: unknown }[] = [
      { id: 'a', marketingOptIn: { granted: true, source: 'profile' } },
      { id: 'b', marketingOptIn: null },
      { id: 'c' },
    ];
    await fillMarketing(rows, ledger);
    expect(asked).toEqual([['b', 'c']]);
    expect(rows[0]!.marketingOptIn).toMatchObject({ granted: true, asked: true });
    expect(rows[1]!.marketingOptIn).toMatchObject({ granted: true, asked: true, source: 'madp_ledger' });
    expect(rows[2]!.marketingOptIn).toBeUndefined();
  });

  it('leaves the rows as they were when the ledger read fails', async () => {
    const rows = [{ id: 'x', marketingOptIn: null as unknown }];
    await fillMarketing(rows, () => Promise.reject(new Error('db down')));
    expect(rows[0]!.marketingOptIn).toBeNull();
  });
});
