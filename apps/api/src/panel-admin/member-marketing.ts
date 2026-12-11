/**
 * The "News and offers" opt-in as the Members screen shows it: `{ granted, at, source, asked }`.
 *
 * MFR's admin API sends that shape. T2O's sends `{ granted, at, source }` without `asked`, and MHO's sends null
 * because MHO keeps a plain true/false, so opted-in T2O and MHO members showed as "Not asked" (2026-12-11). The panel's
 * value is read first; when it says nothing, MADP's own consent ledger (filled by the sync) fills it in.
 */
export type MarketingView = { granted: boolean; at: string | null; source: string | null; asked: boolean };

const str = (v: unknown) => (typeof v === 'string' && v ? v : v instanceof Date ? v.toISOString() : null);

/** The panel's value in the screen's shape, or null when the panel says nothing usable. */
export function panelMarketing(v: unknown): MarketingView | null {
  if (v === true) return { granted: true, at: null, source: null, asked: true };
  if (!v || typeof v !== 'object') return null;
  const m = v as Record<string, unknown>;
  if (m.asked === false) return { granted: false, at: null, source: null, asked: false };
  if (typeof m.granted !== 'boolean') return null;
  return { granted: m.granted, at: str(m.at), source: str(m.source), asked: true };
}

/** A consent ledger row (purpose email_marketing) in the screen's shape. */
export function ledgerMarketing(status: string, capturedAt: Date | string | null): MarketingView | null {
  const at = str(capturedAt);
  if (status === 'granted') return { granted: true, at, source: 'madp_ledger', asked: true };
  // the label reads source "signup" as Declined and anything else as Withdrawn
  if (status === 'denied') return { granted: false, at, source: 'signup', asked: true };
  if (status === 'withdrawn') return { granted: false, at, source: 'madp_ledger', asked: true };
  return null;
}

/**
 * Sets `marketingOptIn` on each row: the panel's value when it has one, else the ledger's (looked up for those rows
 * only), else left as the panel sent it. A failed ledger read leaves the rows as they were.
 */
export async function fillMarketing<T extends { id: string; marketingOptIn?: unknown }>(
  rows: T[],
  ledger: (ids: string[]) => Promise<Map<string, MarketingView>>,
): Promise<T[]> {
  const missing: string[] = [];
  for (const r of rows) {
    const v = panelMarketing(r.marketingOptIn);
    if (v) r.marketingOptIn = v;
    else missing.push(r.id);
  }
  if (!missing.length) return rows;
  const found = await ledger(missing).catch(() => new Map<string, MarketingView>());
  for (const r of rows) {
    const v = found.get(r.id);
    if (v) r.marketingOptIn = v;
  }
  return rows;
}
