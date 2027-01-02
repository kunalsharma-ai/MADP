import 'server-only';
import type { ParentsSummary } from '@madp/contracts';
import { ApiError, api } from '@/lib/api';

/**
 * How many parents there are, for a card on another screen. `brand` 'all' for a screen that always spans every panel,
 * left out for the brand picked at the top. Null when this admin may not open Parents or the number can't be read, so
 * the screen itself still shows.
 */
export async function parentsSummary(brand?: 'all'): Promise<ParentsSummary | null> {
  try {
    return await api<ParentsSummary>('/family/summary', brand ? { headers: { 'x-madp-brand': brand } } : {});
  } catch (e) {
    if (e instanceof ApiError) return null;
    throw e;
  }
}
